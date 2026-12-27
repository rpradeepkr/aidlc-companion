import { StageId, STAGE_IDS } from "./types";

/**
 * Official document title keywords for each stage.
 * Used exclusively to identify the main document header of each stage.
 */
export const STAGE_TITLE_KEYWORDS: Record<StageId, string[]> = {
  idea: ["project vision", "vision & overview", "idea generation"],
  requirements: [
    "software requirements",
    "requirements specification",
    "srs",
    "requirements engineering",
  ],
  architecture: [
    "architecture design",
    "technical blueprint",
  ],
  planning: [
    "implementation & task plan",
    "implementation plan",
    "task plan",
    "implementation planning",
  ],
  testing: [
    "quality assurance & test plan",
    "test plan",
    "qa & test plan",
  ],
  deployment: [
    "deployment & release runbook",
    "deployment runbook",
    "release runbook",
    "deployment & release",
  ],
};

export const STAGE_HEADING_KEYWORDS = STAGE_TITLE_KEYWORDS;

/**
 * Sanitizes common LLM syntax bugs in Mermaid diagram code:
 * 1. Strips accidental code fences.
 * 2. Fixes unquoted parentheses/brackets inside node labels:
 *    e.g. Node[API Gateway (Kong)] -> Node["API Gateway (Kong)"]
 * 3. Prepends `flowchart TD` if diagram nodes exist without a diagram header.
 */
export function cleanMermaidCode(raw: string): string {
  if (!raw) return "";

  let cleaned = raw.trim();

  // Strip leading/trailing code fences if accidentally included inside block
  cleaned = cleaned.replace(/^```(?:mermaid|flowchart|graph)?\s*/i, "");
  cleaned = cleaned.replace(/\s*```$/, "");

  // If the diagram starts with nodes without diagram header, default to flowchart TD
  const hasDiagramHeader =
    /^\s*(flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram|stateDiagram-v2|gantt|pie|gitGraph|journey|quadrantChart|requirementDiagram|sankey-beta|xychart-beta|C4Context)/i.test(
      cleaned
    );
  if (
    !hasDiagramHeader &&
    (cleaned.includes("-->") || cleaned.includes("->") || cleaned.includes("---"))
  ) {
    cleaned = `flowchart TD\n${cleaned}`;
  }

  // Fix unquoted parentheses inside square bracket labels:
  // e.g. Node[API Gateway (Kong)] -> Node["API Gateway (Kong)"]
  cleaned = cleaned.replace(/\[([^"\]\n]*\([^"\]\n]*\)[^"\]\n]*)\]/g, '["$1"]');

  return cleaned.trim();
}

export function stripThinkingTags(text: string): string {
  if (!text) return "";
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/<thought>[\s\S]*$/gi, "")
    .trim();
}

/**
 * Sanitizes stage markdown content to remove:
 * 1. Internal thinking tags (<think>...</think>, <thought>...</thought>).
 * 2. Conversational preambles before the deliverable document starts.
 * 3. Echoed prior-stage deliverables that the LLM may have repeated before the target deliverable.
 *
 * CRITICAL SAFETY INVARIANT: Once the target stage's deliverable begins, this function
 * NEVER slices inside the deliverable itself. Subsections like "3. Work Breakdown Structure"
 * or "2. System Architecture Diagram" are NEVER cut.
 */
export function sanitizeStageContent(content: string, stageId?: StageId): string {
  if (!content) return "";

  // 1. Remove thinking / thought blocks
  let cleaned = stripThinkingTags(content);

  // 2. Find the first top-level heading (# ...)
  const headingRegex = /(?:^|\n)(#[ \t]+[^\n]+)/g;
  const firstMatch = headingRegex.exec(cleaned);

  if (!firstMatch || firstMatch.index === undefined) {
    return cleaned.trim();
  }

  const firstHeadingLine = firstMatch[1].toLowerCase();
  const firstHeadingIndex =
    firstMatch.index === 0 && firstMatch[0].startsWith("#")
      ? 0
      : firstMatch.index + (firstMatch[0].length - firstMatch[1].length);

  // 3. If stageId is provided, check if the first heading is an echo of a PRIOR stage
  if (stageId) {
    const stageIdx = STAGE_IDS.indexOf(stageId);
    if (stageIdx > 0) {
      const priorStages = STAGE_IDS.slice(0, stageIdx);

      const isEchoOfPriorStage = priorStages.some((priorId) => {
        const priorKeywords = STAGE_TITLE_KEYWORDS[priorId] || [];
        return priorKeywords.some((kw) => firstHeadingLine.includes(kw));
      });

      if (isEchoOfPriorStage) {
        // The LLM echoed a prior stage's deliverable before the target deliverable.
        // Search forward for the TARGET stage title heading.
        const targetKeywords = STAGE_TITLE_KEYWORDS[stageId] || [];
        let nextMatch: RegExpExecArray | null;

        while ((nextMatch = headingRegex.exec(cleaned)) !== null) {
          const line = nextMatch[1].toLowerCase();
          const matchesTarget = targetKeywords.some((kw) => line.includes(kw));

          if (matchesTarget) {
            const targetIndex =
              nextMatch.index === 0 && nextMatch[0].startsWith("#")
                ? 0
                : nextMatch.index + (nextMatch[0].length - nextMatch[1].length);
            return cleaned.slice(targetIndex).trim();
          }
        }
      }
    }
  }

  // 4. If the first heading was not an echo of a prior stage,
  // simply slice from the first heading to discard any conversational preamble before it.
  if (firstHeadingIndex > 0) {
    cleaned = cleaned.slice(firstHeadingIndex).trim();
  }

  return cleaned.trim();
}

/**
 * Stream filter that discards content inside <think>...</think> or <thought>...</thought>
 * tags in real-time as chunks arrive from the LLM.
 */
export class StreamThinkingFilter {
  private inThinking = false;
  private buffer = "";

  public processChunk(chunk: string): string {
    this.buffer += chunk;
    let output = "";

    while (this.buffer.length > 0) {
      if (this.inThinking) {
        const lower = this.buffer.toLowerCase();
        const endThinkIdx = lower.indexOf("</think>");
        const endThoughtIdx = lower.indexOf("</thought>");

        let endIdx = -1;
        let tagLen = 0;

        if (endThinkIdx !== -1 && (endThoughtIdx === -1 || endThinkIdx < endThoughtIdx)) {
          endIdx = endThinkIdx;
          tagLen = 8;
        } else if (endThoughtIdx !== -1) {
          endIdx = endThoughtIdx;
          tagLen = 10;
        }

        if (endIdx !== -1) {
          this.inThinking = false;
          this.buffer = this.buffer.slice(endIdx + tagLen);
          // Clean leading newlines right after closing tag if starting fresh output
          if (output === "") {
            this.buffer = this.buffer.replace(/^[\r\n]+/, "");
          }
        } else {
          // Keep trailing characters in case </think> or </thought> is partially in buffer
          const lastLt = this.buffer.lastIndexOf("<");
          if (
            lastLt !== -1 &&
            ("</think>".startsWith(this.buffer.slice(lastLt).toLowerCase()) ||
              "</thought>".startsWith(this.buffer.slice(lastLt).toLowerCase()))
          ) {
            this.buffer = this.buffer.slice(lastLt);
          } else {
            this.buffer = "";
          }
          break;
        }
      } else {
        const lower = this.buffer.toLowerCase();
        const startThinkIdx = lower.indexOf("<think>");
        const startThoughtIdx = lower.indexOf("<thought>");

        let startIdx = -1;
        let tagLen = 0;

        if (startThinkIdx !== -1 && (startThoughtIdx === -1 || startThinkIdx < startThoughtIdx)) {
          startIdx = startThinkIdx;
          tagLen = 7;
        } else if (startThoughtIdx !== -1) {
          startIdx = startThoughtIdx;
          tagLen = 9;
        }

        if (startIdx !== -1) {
          output += this.buffer.slice(0, startIdx);
          this.inThinking = true;
          this.buffer = this.buffer.slice(startIdx + tagLen);
        } else {
          // Check if buffer ends with an incomplete start tag like "<", "<th", "<think"
          const lastLt = this.buffer.lastIndexOf("<");
          if (
            lastLt !== -1 &&
            ("<think>".startsWith(this.buffer.slice(lastLt).toLowerCase()) ||
              "<thought>".startsWith(this.buffer.slice(lastLt).toLowerCase()))
          ) {
            output += this.buffer.slice(0, lastLt);
            this.buffer = this.buffer.slice(lastLt);
            break;
          } else {
            output += this.buffer;
            this.buffer = "";
          }
        }
      }
    }

    return output;
  }

  public flush(): string {
    if (this.inThinking) {
      this.buffer = "";
      return "";
    }
    const rem = this.buffer;
    this.buffer = "";
    return rem;
  }
}

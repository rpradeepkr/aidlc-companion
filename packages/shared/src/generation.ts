import { StagePromptResult } from "./prompts-types";

/** Token the model is asked to emit when a "continuation" request finds nothing left to write. */
export const CONTINUATION_COMPLETE_MARKER = "[[SECTION_COMPLETE]]";

/**
 * Heuristic truncation detector, used when a provider does not report a finish reason
 * (e.g. the VS Code Language Model API). Deliberately conservative to avoid needless continuations.
 */
export function looksTruncated(text: string): boolean {
  const trimmed = (text || "").trimEnd();
  if (!trimmed) return false;

  // Unclosed fenced code block (e.g. a Mermaid diagram cut mid-way).
  const fenceCount = (trimmed.match(/^\s*```/gm) || []).length;
  if (fenceCount % 2 === 1) return true;

  const lastLine = trimmed.split("\n").pop()!.trim();

  // Table row cut mid-way.
  if (lastLine.startsWith("|") && !lastLine.endsWith("|")) return true;

  // Dangling punctuation that implies more content was coming.
  if (/[,(\[{:;&]$/.test(lastLine)) return true;

  // A heading with nothing after it.
  if (/^#{1,6}\s/.test(lastLine)) return true;

  return false;
}

/**
 * Removes a trailing partial line so a continuation can restart cleanly at a line boundary.
 */
export function trimToLastCompleteLine(text: string): string {
  if (!text || text.endsWith("\n")) return text;
  const lastNewline = text.lastIndexOf("\n");
  return lastNewline > 0 ? text.slice(0, lastNewline + 1) : text;
}

/**
 * Appends a continuation to existing text, removing the overlap if the model repeated
 * the tail of what it had already written, and stripping the completion marker.
 */
export function mergeContinuation(existing: string, continuation: string): string {
  let addition = (continuation || "").replace(CONTINUATION_COMPLETE_MARKER, "");
  if (!addition.trim()) return existing;

  // Drop leading "Continuing..."-style chatter if the model ignored instructions.
  addition = addition.replace(/^\s*\(?(continuing|continued|continuation)[^\n]*\n/i, "");

  // Remove any overlap between the end of `existing` and the start of `addition`.
  const maxOverlap = Math.min(800, existing.length, addition.length);
  for (let k = maxOverlap; k >= 12; k--) {
    if (existing.endsWith(addition.slice(0, k))) {
      addition = addition.slice(k);
      break;
    }
  }

  // Also handle the model re-emitting the last complete line verbatim.
  const existingLines = existing.trimEnd().split("\n");
  const lastExistingLine = existingLines[existingLines.length - 1]?.trim();
  const additionLines = addition.replace(/^\n+/, "").split("\n");
  if (lastExistingLine && lastExistingLine.length > 8 && additionLines[0]?.trim() === lastExistingLine) {
    additionLines.shift();
    addition = additionLines.join("\n");
  }

  const base = existing.endsWith("\n") ? existing : `${existing}\n`;
  // Preserve at most one blank line between the two parts.
  const normalizedAddition = addition.replace(/^\n{2,}/, "\n");
  return base + normalizedAddition;
}

/**
 * Builds a prompt asking the model to continue a response that hit the output token limit.
 */
export function buildContinuationPrompt(
  base: StagePromptResult,
  partialOutput: string,
  tailChars = 6000
): StagePromptResult {
  let tail = partialOutput.slice(-tailChars);
  if (tail.length < partialOutput.length) {
    const firstNewline = tail.indexOf("\n");
    if (firstNewline >= 0) tail = tail.slice(firstNewline + 1);
  }

  const systemPrompt = `${base.systemPrompt}

CONTINUATION MODE: Your previous response was cut off by the output token limit. You will be shown the final portion of what you already wrote. Continue seamlessly from exactly where it stops.`;

  const userPrompt = `${base.userPrompt}

=== TEXT ALREADY WRITTEN (final portion) ===
${tail}
=== END OF TEXT ALREADY WRITTEN ===

Continue writing from the very next line after the text above.
- Do NOT repeat any text that was already written.
- Do NOT restart the section or re-emit its heading.
- Do NOT add any preamble such as "Continuing...".
- If the text stopped inside a table, continue with the next row using the same columns.
- If the text stopped inside a code block, continue the code and close the fence.
- If the content is genuinely complete already, reply with exactly ${CONTINUATION_COMPLETE_MARKER}`;

  return { systemPrompt, userPrompt };
}

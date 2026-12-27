import { StageId, StageData, STAGE_IDS, STAGE_METADATA } from "./types";

/**
 * Character budget each prior stage may occupy when injected as context into a later stage.
 * The architecture document is intentionally the largest because every later stage derives from it.
 */
export const PRIOR_STAGE_CONTEXT_BUDGET: Record<StageId, number> = {
  idea: 5000,
  requirements: 12000,
  architecture: 16000,
  planning: 8000,
  testing: 6000,
  deployment: 6000,
};

const CONDENSED_NOTE = "_[…condensed for brevity…]_";

/**
 * Shrinks a Markdown document to roughly `maxChars` while keeping EVERY `## ` section represented.
 * Each section receives a fair share of the budget (unused share is redistributed), and is cut at a
 * line boundary. Open code fences are closed so the condensed output stays valid Markdown.
 */
export function condenseMarkdown(content: string, maxChars: number): string {
  const text = (content || "").trim();
  if (text.length <= maxChars) {
    return text;
  }

  // Split into blocks: preamble (title etc.) + one block per level-2 heading.
  const blocks: string[] = [];
  const lines = text.split("\n");
  let current: string[] = [];
  for (const line of lines) {
    if (/^##\s/.test(line) && current.length > 0) {
      blocks.push(current.join("\n"));
      current = [];
    }
    current.push(line);
  }
  if (current.length) blocks.push(current.join("\n"));

  // Water-filling allocation: small blocks keep everything, the rest share what remains.
  const overheadPerBlock = CONDENSED_NOTE.length + 8;
  let remainingBudget = Math.max(maxChars - blocks.length * overheadPerBlock, blocks.length * 200);
  const allocation = new Array<number>(blocks.length).fill(0);
  let pending = blocks.map((_, i) => i);
  while (pending.length > 0) {
    const share = Math.floor(remainingBudget / pending.length);
    const fits = pending.filter((i) => blocks[i].length <= share);
    if (fits.length === 0) {
      for (const i of pending) allocation[i] = share;
      break;
    }
    for (const i of fits) {
      allocation[i] = blocks[i].length;
      remainingBudget -= blocks[i].length;
    }
    pending = pending.filter((i) => !fits.includes(i));
  }

  return blocks
    .map((block, i) => truncateBlock(block, allocation[i]))
    .join("\n\n")
    .trim();
}

function truncateBlock(block: string, limit: number): string {
  if (block.length <= limit) return block;
  let cut = block.slice(0, limit);
  const lastNewline = cut.lastIndexOf("\n");
  if (lastNewline > 0) {
    cut = cut.slice(0, lastNewline);
  }
  const fenceCount = (cut.match(/^```/gm) || []).length;
  if (fenceCount % 2 === 1) {
    cut += "\n```";
  }
  return `${cut.trimEnd()}\n${CONDENSED_NOTE}`;
}

/**
 * Gathers the content of all stages prior to `targetStage`, condensing each one section-aware
 * so that later sections (e.g. Security, APIs) are never dropped by naive head-truncation.
 */
export function buildContextFromPriorStages(
  targetStage: StageId,
  stages: Record<StageId, StageData>,
  budgets: Partial<Record<StageId, number>> = {}
): string {
  const targetIndex = STAGE_IDS.indexOf(targetStage);
  if (targetIndex <= 0) {
    return "";
  }

  const contextParts: string[] = [];
  for (const stageId of STAGE_IDS.slice(0, targetIndex)) {
    const stage = stages[stageId];
    if (stage && stage.content.trim().length > 0) {
      const budget = budgets[stageId] ?? PRIOR_STAGE_CONTEXT_BUDGET[stageId];
      const content = condenseMarkdown(stage.content, budget);
      contextParts.push(`### Context from Stage [${STAGE_METADATA[stageId].title}]:\n${content}\n`);
    }
  }

  return contextParts.join("\n---\n\n");
}

import { describe, it, expect } from "vitest";
import {
  CONTINUATION_COMPLETE_MARKER,
  buildContinuationPrompt,
  looksTruncated,
  mergeContinuation,
  trimToLastCompleteLine,
} from "./generation";
import { condenseMarkdown } from "./context";

describe("Generation Continuation Helpers", () => {
  it("detects unclosed code fences and cut-off table rows as truncated", () => {
    expect(looksTruncated("```mermaid\nflowchart TD\nA --> B")).toBe(true);
    expect(looksTruncated("| Layer | Tech |\n| API | Node.js")).toBe(true);
    expect(looksTruncated("## 3. Components")).toBe(true);
    expect(looksTruncated("Complete sentence ending cleanly.")).toBe(false);
    expect(looksTruncated("```mermaid\nflowchart TD\nA --> B\n```")).toBe(false);
  });

  it("trims partial trailing line cleanly", () => {
    expect(trimToLastCompleteLine("line 1\nline 2\npartial")).toBe("line 1\nline 2\n");
    expect(trimToLastCompleteLine("line 1\nline 2\n")).toBe("line 1\nline 2\n");
  });

  it("merges continuations without duplicating overlap or marker", () => {
    const existing = "| A | 1 |\n| B | 2 |\n";
    const continuation = "| B | 2 |\n| C | 3 |\n";
    const merged = mergeContinuation(existing, continuation);
    expect(merged).toBe("| A | 1 |\n| B | 2 |\n| C | 3 |\n");

    const done = mergeContinuation(existing, CONTINUATION_COMPLETE_MARKER);
    expect(done).toBe(existing);
  });

  it("builds a continuation prompt referencing the written tail", () => {
    const prompt = buildContinuationPrompt(
      { systemPrompt: "SYS", userPrompt: "USR" },
      "## 1. Stack\n| Front-end | React |\n"
    );
    expect(prompt.systemPrompt).toContain("CONTINUATION MODE");
    expect(prompt.userPrompt).toContain("| Front-end | React |");
    expect(prompt.userPrompt).toContain(CONTINUATION_COMPLETE_MARKER);
  });
});

describe("Section-Aware Context Condensing", () => {
  it("keeps every ## section represented when shrinking a long document", () => {
    const doc = [
      "# Architecture",
      "## 1. Overview\n" + "A".repeat(1000),
      "## 2. Diagram\n```mermaid\nflowchart TD\nA-->B\n" + "B".repeat(500) + "\n```",
      "## 3. Security\n" + "C".repeat(1000),
    ].join("\n\n");

    const condensed = condenseMarkdown(doc, 1200);
    expect(condensed).toContain("## 1. Overview");
    expect(condensed).toContain("## 2. Diagram");
    expect(condensed).toContain("## 3. Security");
    const fences = (condensed.match(/^```/gm) || []).length;
    expect(fences % 2).toBe(0);
  });
});

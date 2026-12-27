import { describe, it, expect } from "vitest";
import {
  stripThinkingTags,
  sanitizeStageContent,
  StreamThinkingFilter,
  cleanMermaidCode,
} from "./sanitizer";
import {
  ARCHITECTURE_SECTIONS,
  assembleArchitectureDocument,
  buildArchitectureSectionPrompt,
  isArchitectureSectionEmpty,
  normalizeArchitectureSection,
} from "./architecture";
import { createInitialStages } from "./types";

describe("Sanitizer Utilities", () => {
  it("should strip <think> and <thought> tags", () => {
    const raw = `<think>
I need to flesh this out professionally.
Let me draft each section.
</think>
# Project Vision & Overview
## 1. Executive Summary
CodeReviewAI is an automated code review platform.`;

    const cleaned = stripThinkingTags(raw);
    expect(cleaned).not.toContain("<think>");
    expect(cleaned).not.toContain("Let me draft each section");
    expect(cleaned).toContain("# Project Vision & Overview");
    expect(cleaned).toContain("CodeReviewAI is an automated code review platform.");
  });

  it("should strip conversational preamble before top heading #", () => {
    const raw = `The required structure is:
Project Vision & Overview
1. Executive Summary
Source material:
Product name: CodeReviewAI
I need to flesh this out professionally...
Let me draft each section:
Looks complete. I'll generate the response.
# Project Vision & Overview
## 1. Executive Summary
CodeReviewAI is an automated code review platform.`;

    const sanitized = sanitizeStageContent(raw);
    expect(sanitized.startsWith("# Project Vision & Overview")).toBe(true);
    expect(sanitized).not.toContain("The required structure is:");
    expect(sanitized).not.toContain("Looks complete.");
    expect(sanitized).toContain("CodeReviewAI is an automated code review platform.");
  });

  it("should strip echoed prior stage deliverables when stageId is provided", () => {
    const rawWithEcho = `Here is the prior context:
# Project Vision & Overview
## 1. Executive Summary
CodeReviewAI is an automated code review platform.

Now generating requirements:
# Software Requirements Specification (SRS)
## 1. Scope & Boundaries
The system intercepts pull requests.`;

    const sanitized = sanitizeStageContent(rawWithEcho, "requirements");
    expect(sanitized.startsWith("# Software Requirements Specification (SRS)")).toBe(true);
    expect(sanitized).not.toContain("Project Vision & Overview");
    expect(sanitized).not.toContain("Here is the prior context:");
    expect(sanitized).toContain("## 1. Scope & Boundaries");
  });

  it("should NOT cut implementation plan in half when subsections contain headings", () => {
    const rawPlanning = `# Implementation & Task Plan
## 1. Milestone Roadmap
Phase 1: Ingestion & Auth (Weeks 1-2)
Phase 2: Core Analysis Engine (Weeks 3-4)

## 2. Epics & User Stories
Epic 1: PR Interception & Webhook Processing
- Story 1.1: Webhook receiver Fastify route

# 3. Work Breakdown Structure (Tasks)
- Task 1: Set up Fastify server
- Task 2: Validate GitHub webhook HMAC

## 4. Risk Mitigation Plan
- Risk 1: Webhook burst traffic`;

    const sanitized = sanitizeStageContent(rawPlanning, "planning");
    expect(sanitized.startsWith("# Implementation & Task Plan")).toBe(true);
    expect(sanitized).toContain("## 1. Milestone Roadmap");
    expect(sanitized).toContain("Phase 1: Ingestion & Auth");
    expect(sanitized).toContain("## 2. Epics & User Stories");
    expect(sanitized).toContain("# 3. Work Breakdown Structure (Tasks)");
    expect(sanitized).toContain("## 4. Risk Mitigation Plan");
  });

  it("should filter stream chunks containing <think> tags in real-time", () => {
    const filter = new StreamThinkingFilter();
    const chunks = [
      "<think>",
      "\nThinking about the architecture...",
      "\nEvaluating options...",
      "\n</think>\n",
      "# Project Vision & Overview\n",
      "## 1. Executive Summary\n",
      "Content here.",
    ];

    const emitted: string[] = [];
    for (const chunk of chunks) {
      const processed = filter.processChunk(chunk);
      if (processed) {
        emitted.push(processed);
      }
    }
    const rem = filter.flush();
    if (rem) {
      emitted.push(rem);
    }

    const fullOutput = emitted.join("");
    expect(fullOutput).not.toContain("Thinking about the architecture");
    expect(fullOutput).not.toContain("<think>");
    expect(fullOutput).toContain("# Project Vision & Overview");
    expect(fullOutput).toContain("Content here.");
  });

  it("should sanitize Mermaid syntax with unquoted parentheses in node labels", () => {
    const raw = `flowchart TD
  Client[Web App (React)] --> Gateway[API Gateway (Kong)]
  Gateway --> Service[Auth Service (JWT)]`;

    const cleaned = cleanMermaidCode(raw);
    expect(cleaned).toContain('Client["Web App (React)"]');
    expect(cleaned).toContain('Gateway["API Gateway (Kong)"]');
    expect(cleaned).toContain('Service["Auth Service (JWT)"]');
  });

  it("should prepend flowchart TD if diagram nodes exist without header", () => {
    const raw = `Client --> Gateway\nGateway --> Database`;
    const cleaned = cleanMermaidCode(raw);
    expect(cleaned.startsWith("flowchart TD")).toBe(true);
  });

  it("should strip accidental code fences inside Mermaid block", () => {
    const raw = "```mermaid\nflowchart TD\nA --> B\n```";
    const cleaned = cleanMermaidCode(raw);
    expect(cleaned).not.toContain("```");
    expect(cleaned).toContain("A --> B");
  });

  it("should build sectioned architecture prompts and normalize responses", () => {
    const stages = createInitialStages();
    stages.idea.content = "# Project Vision & Overview\nCodeReviewAI";
    stages.requirements.content = "# Software Requirements Specification\nFR-01: PR scan";

    const section1 = ARCHITECTURE_SECTIONS[0];
    const p1 = buildArchitectureSectionPrompt(section1, stages, [], "Use TypeScript");
    expect(p1.systemPrompt).toContain(`Section 1 of ${ARCHITECTURE_SECTIONS.length}`);
    expect(p1.systemPrompt).toContain("## 1. Architecture Overview & Technology Stack");
    expect(p1.userPrompt).toContain("CodeReviewAI");
    expect(p1.userPrompt).toContain("Use TypeScript");

    const raw = `Sure! Here is section 1:\n# Architecture Design & Technical Blueprint\n## 1. Architecture Overview & Technology Stack\n### 1.1 Architectural Style\nModular monolith deployed on containers to meet NFR-01.\n## 2. System Architecture Diagram\nShould be trimmed.`;
    const normalized = normalizeArchitectureSection(raw, section1);
    expect(normalized.startsWith("## 1. Architecture Overview & Technology Stack")).toBe(true);
    expect(normalized).not.toContain("Sure!");
    expect(normalized).not.toContain("Should be trimmed");
    expect(isArchitectureSectionEmpty(normalized)).toBe(false);

    const p2 = buildArchitectureSectionPrompt(ARCHITECTURE_SECTIONS[1], stages, [normalized]);
    expect(p2.userPrompt).toContain("Modular monolith");

    const assembled = assembleArchitectureDocument([normalized]);
    expect(assembled.startsWith("# Architecture Design & Technical Blueprint")).toBe(true);
  });
});

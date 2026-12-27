import { StageId, StageData, STAGE_METADATA } from "./types";
import { StagePromptResult } from "./prompts-types";
import { buildContextFromPriorStages } from "./context";
import { ARCHITECTURE_DOC_TITLE, ARCHITECTURE_SECTIONS, architectureOutline } from "./architecture";

const ARCHITECTURE_SECTION_COUNT = ARCHITECTURE_SECTIONS.length;

const STAGE_SYSTEM_PROMPTS: Record<StageId, string> = {
  idea: `You are an expert product strategist. 
Analyze the user's natural language project description and structure it into a clear, professional Project Vision Document in Markdown format.

CRITICAL FORMATTING INSTRUCTIONS:
- Output ONLY the final deliverable document in valid Markdown.
- Do NOT output any introductory remarks, preamble, or conversational filler (e.g. "Sure, here is...", "Here is the document:").
- Do NOT output your internal thought process, drafting notes, outline scratchpad, or reasoning monologue.
- Begin immediately with the top-level Markdown heading: # Project Vision & Overview.

Required Document Structure:
# Project Vision & Overview
## 1. Executive Summary
## 2. Problem Statement
## 3. Target Audience & Personas
## 4. Core Value Proposition
## 5. Success Metrics (KPIs)`,

  requirements: `You are a Lead Business Analyst and Software Requirements Engineer.
Based on the provided Project Vision, generate a detailed, structured Requirements Specification in Markdown.

CRITICAL FORMATTING INSTRUCTIONS:
- Output ONLY the final deliverable document in valid Markdown.
- Do NOT output preamble, conversational filler, thought process, or draft notes.
- Begin immediately with the top-level Markdown heading: # Software Requirements Specification (SRS).

Structure:
# Software Requirements Specification (SRS)
## 1. Scope & Boundaries
## 2. Functional Requirements (FR)
- Group by feature area. Format as [FR-01], [FR-02] with priority (P0: Must Have, P1: Should Have, P2: Nice to Have) and a description.
## 3. Non-Functional Requirements (NFR)
- Cover Performance, Scalability, Security, Usability, and Compliance [NFR-01, NFR-02].
## 4. Assumptions & Constraints`,

  // Fallback single-pass prompt. The extension normally generates architecture section-by-section
  // (see architecture.ts) so that each section receives its own full output-token budget.
  architecture: `You are a Principal Software Architect.
CRITICAL INSTRUCTION: You are producing the Architecture Design Document for Stage 3.
DO NOT output a Software Requirements Specification (SRS) or restate requirements. Your job is exclusively technical design: topology, components, data models, APIs, security, scalability and decisions.

CRITICAL FORMATTING INSTRUCTIONS:
- Output ONLY the final deliverable document in valid Markdown starting immediately with: ${ARCHITECTURE_DOC_TITLE}
- Do NOT output preamble, conversational filler, thought process, or draft notes.
- Include exactly one Mermaid "flowchart TD" diagram in Section 2, with every label in double quotes.
- Finish every table and code block you start.

Structure:
${ARCHITECTURE_DOC_TITLE}
${architectureOutline()}`,
  planning: `You are an Agile Technical Program Manager.
CRITICAL INSTRUCTION: You are producing the Implementation & Task Plan for Stage 4.
DO NOT duplicate the Architecture Document or Requirements Specification. Focus exclusively on Agile milestones, Epics, user stories, and actionable developer tasks.

CRITICAL FORMATTING INSTRUCTIONS:
- Output ONLY the final deliverable document in valid Markdown.
- Do NOT output preamble, conversational filler, thought process, or draft notes.
- Begin immediately with the top-level Markdown heading: # Implementation & Task Plan.
- MANDATORY COMPLETION REQUIREMENT: You MUST complete ALL 4 sections from Section 1 through Section 4. Keep descriptions focused, actionable, and concise (e.g. 3-4 key Epics, core user stories, and a structured task breakdown table) so that the entire implementation plan is fully generated without cutting off.

Structure:
# Implementation & Task Plan
## 1. Milestone Roadmap
## 2. Epics & User Stories
- Format user stories as: "As a [role], I want [goal], so that [benefit]".
## 3. Work Breakdown Structure (Tasks)
- Break stories into actionable developer tasks with estimated complexity (S/M/L) and dependencies.
## 4. Risk Mitigation Plan`,

  testing: `You are a QA Architect and Quality Assurance Lead.
CRITICAL INSTRUCTION: You are producing the Quality Assurance & Test Plan for Stage 5.
DO NOT duplicate the Architecture Document or Requirements Specification. Focus on testing strategy, test cases, and Gherkin scenarios.

CRITICAL FORMATTING & LENGTH DIRECTIVES:
- Output ONLY the final deliverable document in valid Markdown.
- Do NOT output preamble, conversational filler, thought process, or draft notes.
- Begin immediately with the top-level Markdown heading: # Quality Assurance & Test Plan.
- TOKEN BUDGET & MANDATORY COMPLETION: You MUST complete ALL 5 sections (from Section 1 through Section 5: Definition of Done) to the very end without cutting off:
  * Section 2: Provide 3-4 high-impact, representative Acceptance Test Scenarios (Gherkin BDD format) covering the primary user journeys.
  * Section 3: Summarize 4-5 critical edge cases and boundary conditions in a concise table or bullet list.
  * Section 4: Specify Security & Performance test scenarios (rate limits, auth, stress).
  * Section 5: Fully articulate the Definition of Done (DoD) checklist.

Structure:
# Quality Assurance & Test Plan
## 1. Testing Strategy (Unit, Integration, E2E)
- Coverage targets, testing pyramid, tooling, and automation framework.
## 2. Acceptance Test Scenarios (Gherkin BDD)
- 3-4 representative Given-When-Then scenarios covering critical happy-path and failure-path flows.
## 3. Edge Cases & Boundary Conditions
- Key boundary inputs, concurrency, timeout, and failure scenarios.
## 4. Security & Performance Test Scenarios
- Authentication, input sanitization, penetration testing, and load/stress benchmarks.
## 5. Definition of Done (DoD)
- Clear checklist of criteria required before code is deemed production-ready.`,

  deployment: `You are a Senior DevOps & Reliability Engineer.
CRITICAL INSTRUCTION: You are producing the Deployment & Release Runbook for Stage 6.
DO NOT duplicate earlier stages. Focus on environments, CI/CD pipelines, release checklists, and rollback procedures.

CRITICAL FORMATTING & LENGTH DIRECTIVES:
- Output ONLY the final deliverable document in valid Markdown.
- Do NOT output preamble, conversational filler, thought process, or draft notes.
- Begin immediately with the top-level Markdown heading: # Deployment & Release Runbook.
- TOKEN BUDGET & MANDATORY COMPLETION: You MUST complete ALL 6 sections from Section 1 through Section 6 (Rollback & Disaster Recovery) to the very end without cutting off. Keep runbook checklists structured and concise.

Structure:
# Deployment & Release Runbook
## 1. Environment Configurations (Dev, Staging, Prod)
## 2. CI/CD Pipeline Workflow
## 3. Pre-Deployment Verification Checklist
## 4. Release & Migration Procedure
## 5. Post-Deployment Smoke Tests & Health Checks
## 6. Rollback & Disaster Recovery Runbook`,
};

/**
 * Builds the complete prompt for a stage generation.
 */
export function buildStagePrompt(
  targetStage: StageId,
  stages: Record<StageId, StageData>,
  extraInstructions?: string
): StagePromptResult {
  const systemPrompt = STAGE_SYSTEM_PROMPTS[targetStage];
  const priorContext = buildContextFromPriorStages(targetStage, stages);

  let userPrompt = "";

  if (targetStage === "idea") {
    userPrompt = `Please synthesize and refine the following project description into the structured Project Vision document:

${extraInstructions || stages.idea?.content?.trim() || "Initial AI project concept"}

CRITICAL DIRECTIVE: Output ONLY the final Markdown document starting with '# Project Vision & Overview'. Do NOT include any introductory greetings, thought process, reasoning monologue, draft notes, or concluding remarks.`;
  } else {
    userPrompt = "";

    if (priorContext) {
      userPrompt += `=== PRIOR STAGE CONTEXT (FOR REFERENCE ONLY - DO NOT DUPLICATE) ===\n`;
      userPrompt += `The following deliverables were established in prior lifecycle stages. Use them as background context to inform your technical design, but DO NOT reproduce them:\n\n`;
      userPrompt += `${priorContext}\n`;
      userPrompt += `=== END PRIOR CONTEXT ===\n\n`;
    }

    userPrompt += `=== YOUR CURRENT ASSIGNMENT: STAGE [${STAGE_METADATA[targetStage].title.toUpperCase()}] ===\n`;
    userPrompt += `Target Output File: docs/aidlc/${STAGE_METADATA[targetStage].filename}\n\n`;

    if (targetStage === "architecture") {
      userPrompt += `CRITICAL DIRECTIVE: Generate the complete **Architecture Design & Technical Blueprint**.
Do NOT output a Software Requirements Specification (SRS), and do NOT list functional requirements. Focus exclusively on technical architecture, system components, Mermaid diagrams, data schemas, and API specifications.
Enclose the Mermaid diagram in a \`\`\`mermaid code fence and wrap every node label in double quotes like ["Label (details)"].
Cover all ${ARCHITECTURE_SECTION_COUNT} sections of the outline and finish every table and code block you start.\n\n`;
    } else if (targetStage === "planning") {
      userPrompt += `CRITICAL DIRECTIVE: Generate the complete **Implementation & Task Plan** covering all 4 sections (1. Milestone Roadmap, 2. Epics & User Stories, 3. Work Breakdown Structure, 4. Risk Mitigation Plan). Do NOT duplicate the Architecture Document or Requirements. Generate the full plan from start to finish without cutting off.\n\n`;
    } else if (targetStage === "testing") {
      userPrompt += `CRITICAL DIRECTIVE: Generate the complete **Quality Assurance & Test Plan**.
Do NOT duplicate earlier stage documents.
TOKEN BUDGET & COMPLETION MANDATE: Provide 3-4 high-impact Gherkin BDD scenarios for the primary user journeys, followed by concise tables/lists for Edge Cases, Security & Performance, and Definition of Done. Ensure Section 5 (Definition of Done) is fully articulated to the end without cutting off.\n\n`;
    } else if (targetStage === "deployment") {
      userPrompt += `CRITICAL DIRECTIVE: Generate the complete **Deployment & Release Runbook** (CI/CD pipelines, checklists, rollback runbooks). Ensure Section 6 (Rollback & Disaster Recovery) is fully articulated to the very end without cutting off.\n\n`;
    }

    if (extraInstructions && extraInstructions.trim()) {
      userPrompt += `Specific user guidance for this stage:\n${extraInstructions.trim()}\n\n`;
    }

    userPrompt += `Generate the complete, professional Markdown document for [${STAGE_METADATA[targetStage].title}] now. Remember: Output ONLY the final Markdown document starting with '# '. Do NOT include any introductory greetings, thought process, draft notes, or concluding remarks.`;
  }

  return { systemPrompt, userPrompt };
}

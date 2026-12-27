import { StageId, StageData } from "./types";
import { StagePromptResult } from "./prompts-types";
import { buildContextFromPriorStages, condenseMarkdown } from "./context";
import { stripThinkingTags } from "./sanitizer";
import { ArchitectureContract, formatContractForPrompt } from "./architectureContract";

export const ARCHITECTURE_DOC_TITLE = "# Architecture Design & Technical Blueprint";

export interface ArchitectureSectionSpec {
  number: number;
  title: string;
  /** Detailed brief for the model: what this section must contain. */
  brief: string;
}

/**
 * The architecture document is generated one section per AI request so that each section gets
 * the full output-token budget. Order matters: later sections build on names established earlier.
 */
export const ARCHITECTURE_SECTIONS: ArchitectureSectionSpec[] = [
  {
    number: 1,
    title: "Architecture Overview & Technology Stack",
    brief: `- ### 1.1 Architectural Style: state the chosen style (e.g. modular monolith, microservices, serverless, event-driven) and justify it against the key NFRs and team/scale constraints.
- ### 1.2 Key Quality Attributes: a table | Quality Attribute | Target | Driving Requirement (NFR-xx) | Architectural Tactic |.
- ### 1.3 Technology Stack: a table | Layer | Technology | Version / Edition | Rationale | Requirements Addressed |, covering Front-end, Back-end, API layer/Gateway, Database(s), Cache, Messaging/Queues, Storage, AuthN provider, Observability, Cloud/Infrastructure, CI/CD.
- ### 1.4 System Context: a short paragraph describing users, external systems and trust boundaries.`,
  },
  {
    number: 2,
    title: "System Architecture Diagram (Mermaid)",
    brief: `- Provide ONE complete, valid Mermaid diagram in a \`\`\`mermaid code block that starts with "flowchart TD".
- Use subgraphs for layers (Clients, Edge/Gateway, Application Services, Data Stores, External Services) and 10-25 nodes, using the exact component and technology names from Section 1.
- Label important edges with protocol or purpose (e.g. -->|"REST / HTTPS"|).
- MERMAID SYNTAX RULES: node IDs are alphanumeric without spaces; wrap EVERY node label and edge label in double quotes, e.g. API["API Gateway (Kong)"]; never use HTML tags, semicolons or parentheses outside quotes; subgraph titles in quotes, e.g. subgraph Data["Data Layer"]; close every subgraph with "end".
- After the diagram, add ### 2.1 Key Request Flows: 3-4 numbered walkthroughs of the most important flows (e.g. sign-in, core transaction) referencing node names.`,
  },
  {
    number: 3,
    title: "Component Breakdown & Responsibilities",
    brief: `- Start with a summary table | Component | Responsibility | Tech | Owns Data | Exposes | Depends On |, one row per component shown in the Section 2 diagram (typically 5-8 components).
- Then a ### 3.x subsection per core component with: responsibilities, key internal modules, inbound/outbound interfaces, data owned, scaling characteristics, and failure impact.
- End with ### External Integrations: a table | Integration | Purpose | Protocol | Failure Handling |.`,
  },
  {
    number: 4,
    title: "Data Models, Schemas & Entity Relationships",
    brief: `- ### 4.1 Entities: for EACH core entity (cover all entities needed by the functional requirements, typically 5-10), a table | Field | Type | Constraints | Description |, preceded by a #### heading with the table/collection name.
- ### 4.2 Relationships: bullet list using cardinality notation (e.g. User 1—N Expense) with foreign keys and cascade rules.
- ### 4.3 Indexing & Query Patterns: table | Index | Table | Columns | Purpose |.
- ### 4.4 Data Lifecycle: retention, soft-delete/archival, migrations strategy, and PII classification.`,
  },
  {
    number: 5,
    title: "API Specifications & Interfaces",
    brief: `- ### 5.1 API Conventions: style (REST/GraphQL/gRPC), base path & versioning, auth header, pagination, idempotency, standard error envelope.
- ### 5.2 Endpoint Catalogue: table | Method | Endpoint | Auth / Role | Request Summary | Success Response | Error Codes | Requirement |, covering every primary functional requirement (typically 10-20 endpoints), grouped by resource.
- ### 5.3 Example Payloads: 2-3 of the most important endpoints with compact JSON request and response examples in \`\`\`json blocks.
- ### 5.4 Asynchronous Interfaces: events, queues, webhooks or WebSocket channels with producer, consumer and payload summary (write "Not applicable" with a reason if none).`,
  },
  {
    number: 6,
    title: "Security Architecture",
    brief: `- ### 6.1 Authentication: identity provider, flows (e.g. OAuth2/OIDC, passwordless), token types, lifetimes, refresh and revocation.
- ### 6.2 Authorization: model (RBAC/ABAC) with a permission matrix table | Role | Resource | Allowed Actions |.
- ### 6.3 Data Protection: encryption in transit and at rest, key management, secrets management, PII handling and masking.
- ### 6.4 Application Security Controls: input validation, OWASP Top 10 mitigations, CSRF/CORS, dependency scanning, security headers.
- ### 6.5 Audit Logging & Compliance: what is logged, retention, and mapping to compliance/NFR requirements.`,
  },
  {
    number: 7,
    title: "Scalability, Performance & Resilience",
    brief: `- ### 7.1 Scaling Strategy: horizontal/vertical scaling per component, statelessness, autoscaling triggers, database scaling (read replicas, partitioning).
- ### 7.2 Caching Strategy: table | Data | Cache Layer | Key Pattern | TTL | Invalidation |.
- ### 7.3 Rate Limiting & Traffic Management: limits per client/role, algorithm, back-pressure and queueing.
- ### 7.4 Fault Tolerance & High Availability: failure-mode table | Failure | Detection | Mitigation | User Impact |, plus retries, timeouts, circuit breakers and multi-AZ setup.
- ### 7.5 Backup & Disaster Recovery: backup schedule, RPO/RTO targets, restore procedure.
- ### 7.6 Observability: logs, metrics, traces, dashboards, alerting, and SLOs/SLIs tied to the NFR targets.`,
  },
  {
    number: 8,
    title: "Architecture Decisions, Trade-offs & Risks",
    brief: `- ### 8.1 Architecture Decision Records: table | ID | Decision | Alternatives Considered | Rationale | Consequences |, with 5-8 ADRs covering the most significant choices made in Sections 1-7.
- ### 8.2 Technical Risks: table | Risk | Likelihood | Impact | Mitigation |.
- ### 8.3 Open Questions & Future Evolution: bullet list of unresolved decisions and how the architecture can evolve (e.g. scale-out path).`,
  },
];

export function architectureSectionHeading(spec: ArchitectureSectionSpec): string {
  return `## ${spec.number}. ${spec.title}`;
}

/** Outline used both for orientation inside section prompts and for single-pass fallbacks. */
export function architectureOutline(): string {
  return ARCHITECTURE_SECTIONS.map((s) => architectureSectionHeading(s)).join("\n");
}

/**
 * Builds the prompt for ONE architecture section.
 * @param writtenSections normalized Markdown of the sections already generated (in order).
 * @param contract optional canonical Architecture Contract (single source of truth when available).
 */
export function buildArchitectureSectionPrompt(
  spec: ArchitectureSectionSpec,
  stages: Record<StageId, StageData>,
  writtenSections: string[],
  extraInstructions?: string,
  contract?: ArchitectureContract
): StagePromptResult {
  const total = ARCHITECTURE_SECTIONS.length;
  const heading = architectureSectionHeading(spec);

  const systemPrompt = `You are a Principal Software Architect writing the Architecture Design & Technical Blueprint for this product, ONE SECTION AT A TIME.
This is the backbone deliverable of the lifecycle: the implementation plan, test plan and deployment runbook are all derived from it. Be specific, concrete and internally consistent. Prefer precise names, numbers and tables over generic prose.

You are now writing ONLY Section ${spec.number} of ${total}: "${spec.title}".

OUTPUT RULES:
- Output ONLY valid Markdown for this section, starting with exactly this heading line: ${heading}
- Do NOT output the document title, any other section, a preamble, closing remarks, or your reasoning.
- Use "### ${spec.number}.1", "### ${spec.number}.2", ... for subsections.
- Reuse EXACTLY the technology, component IDs/names, entity names, and endpoint paths established in the canonical contract / prior sections. Never contradict them.
- Reference requirement IDs (FR-xx / NFR-xx) where they drive a design choice.
- Always finish every table and code block you start. Keep table cells concise and on one line.
- Do NOT write a requirements specification or restate the requirements.

SECTION ${spec.number} BRIEF:
${spec.brief}

FULL DOCUMENT OUTLINE (orientation only; write just Section ${spec.number}):
${architectureOutline()}`;

  const priorContext = buildContextFromPriorStages("architecture", stages);

  let userPrompt = "";
  if (priorContext) {
    userPrompt += `=== PRODUCT CONTEXT FROM PRIOR STAGES (reference only, do not reproduce) ===\n${priorContext}\n=== END PRODUCT CONTEXT ===\n\n`;
  }
  if (contract) {
    userPrompt += `=== CANONICAL ARCHITECTURE CONTRACT (single source of truth — use exact names/IDs/paths) ===\n${formatContractForPrompt(contract)}\n=== END CANONICAL CONTRACT ===\n\n`;
  } else {
    const written = writtenSections.filter((s) => s.trim().length > 0);
    const writtenContext = written.length
      ? condenseMarkdown(written.join("\n\n"), 18000)
      : "None yet. This is the first section.";
    userPrompt += `=== ARCHITECTURE SECTIONS ALREADY WRITTEN (stay consistent with these) ===\n${writtenContext}\n=== END SECTIONS ALREADY WRITTEN ===\n\n`;
  }
  if (extraInstructions && extraInstructions.trim()) {
    userPrompt += `User guidance for the architecture:\n${extraInstructions.trim()}\n\n`;
  }
  userPrompt += `Write Section ${spec.number} now, starting with '${heading}'. Output only that section.`;

  return { systemPrompt, userPrompt };
}

/**
 * Cleans a raw section response:
 * - strips thinking tags, document titles and any preamble before the section heading,
 * - cuts off any other numbered "## N." sections the model ran ahead into,
 * - canonicalizes the heading line.
 */
export function normalizeArchitectureSection(raw: string, spec: ArchitectureSectionSpec): string {
  let text = stripThinkingTags(raw || "").replace(/\r\n/g, "\n");

  // Remove document-title lines (single '#').
  text = text
    .split("\n")
    .filter((line) => !/^#\s/.test(line))
    .join("\n");

  const lines = text.split("\n");
  const ownHeading = new RegExp(`^##\\s*(?:section\\s*)?${spec.number}\\s*[.):-]?\\s`, "i");
  const anyNumberedH2 = /^##\s*(?:section\s*)?(\d+)\s*[.):-]?\s/i;

  let start = lines.findIndex((l) => ownHeading.test(l));
  if (start === -1) {
    // Fall back to the first level-2 heading of any kind, else keep everything.
    start = lines.findIndex((l) => /^##\s/.test(l) && !anyNumberedH2.test(l));
  }

  let body: string[];
  if (start >= 0) {
    body = lines.slice(start + 1);
  } else {
    body = lines;
  }

  // Cut at the next numbered level-2 heading belonging to another section.
  const runAway = body.findIndex((l) => {
    const m = l.match(anyNumberedH2);
    return !!m && Number(m[1]) !== spec.number;
  });
  if (runAway >= 0) {
    body = body.slice(0, runAway);
  }

  const bodyText = body.join("\n").trim();
  return `${architectureSectionHeading(spec)}\n\n${bodyText}`.trim();
}

/** True when a normalized section has no meaningful body beyond its heading. */
export function isArchitectureSectionEmpty(normalized: string): boolean {
  const body = normalized.split("\n").slice(1).join("\n").trim();
  return body.length < 40;
}

/** Assembles the final document from normalized sections. */
export function assembleArchitectureDocument(sections: string[]): string {
  const parts = sections.filter((s) => s && s.trim().length > 0);
  return `${ARCHITECTURE_DOC_TITLE}\n\n${parts.join("\n\n")}\n`;
}

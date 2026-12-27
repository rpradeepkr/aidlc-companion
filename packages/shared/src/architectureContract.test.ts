import { describe, it, expect } from "vitest";
import {
  buildArchitectureContractPrompt,
  formatContractForPrompt,
  parseArchitectureContract,
} from "./architectureContract";
import { ARCHITECTURE_SECTIONS, buildArchitectureSectionPrompt } from "./architecture";
import { createInitialStages } from "./types";

const SAMPLE_CONTRACT = {
  architecturalStyle: "Modular Monolith",
  techStack: [
    { layer: "Front-end", technology: "React 18 + Vite", rationale: "Fast UI iteration" },
    { layer: "Back-end", technology: "Node.js + Fastify", rationale: "Low-latency JSON APIs" },
  ],
  components: [
    {
      id: "ApiGateway",
      name: "API Gateway",
      responsibility: "Routes requests and verifies JWTs",
      tech: "Fastify",
    },
    {
      id: "LedgerService",
      name: "Ledger Service",
      responsibility: "Handles splits and settlements",
      tech: "TypeScript",
      ownsData: "expenses, settlements",
    },
  ],
  entities: [
    { name: "users", keyFields: ["id", "email"], relationships: ["users 1-N expenses"] },
    { name: "expenses", keyFields: ["id", "amount_cents", "payer_id"] },
  ],
  endpoints: [
    { method: "POST", path: "/api/v1/expenses", summary: "Create an expense", auth: "JWT" },
    { method: "GET", path: "/api/v1/balances", summary: "Fetch group balances", auth: "JWT" },
  ],
  externalIntegrations: [{ name: "SendGrid", purpose: "Transactional emails" }],
  nfrTargets: [{ id: "NFR-01", target: "p95 latency < 200ms" }],
};

describe("Architecture Contract Helpers", () => {
  it("parses valid raw JSON contract", () => {
    const result = parseArchitectureContract(JSON.stringify(SAMPLE_CONTRACT));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.contract.architecturalStyle).toBe("Modular Monolith");
      expect(result.contract.components[0].id).toBe("ApiGateway");
      expect(result.contract.endpoints[0].path).toBe("/api/v1/expenses");
    }
  });

  it("parses fenced JSON wrapped with thinking tags and prose", () => {
    const raw = `<think>Drafting contract...</think>
Here is the contract:
\`\`\`json
${JSON.stringify(SAMPLE_CONTRACT, null, 2)}
\`\`\`
Hope this helps!`;

    const result = parseArchitectureContract(raw);
    expect(result.ok).toBe(true);
  });

  it("reports clear errors for malformed JSON or missing required fields", () => {
    const badJson = parseArchitectureContract("{ not valid json }");
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error).toContain("invalid JSON");

    const missingFields = parseArchitectureContract(JSON.stringify({ architecturalStyle: "Monolith" }));
    expect(missingFields.ok).toBe(false);
    if (!missingFields.ok) expect(missingFields.error).toContain("schema mismatch");
  });

  it("formats contract compactly and injects it into section prompts", () => {
    const formatted = formatContractForPrompt(SAMPLE_CONTRACT);
    expect(formatted).toContain("ApiGateway (API Gateway)");
    expect(formatted).toContain("POST /api/v1/expenses [JWT]");
    expect(formatted).toContain("NFR-01: p95 latency < 200ms");

    const stages = createInitialStages();
    stages.requirements.content = "FR-01: Split expenses";

    const promptWithContract = buildArchitectureSectionPrompt(
      ARCHITECTURE_SECTIONS[1],
      stages,
      ["## 1. Old prose that should not dominate"],
      undefined,
      SAMPLE_CONTRACT
    );
    expect(promptWithContract.userPrompt).toContain("CANONICAL ARCHITECTURE CONTRACT");
    expect(promptWithContract.userPrompt).toContain("LedgerService");
    expect(promptWithContract.userPrompt).not.toContain("Old prose that should not dominate");

    const promptFallback = buildArchitectureSectionPrompt(
      ARCHITECTURE_SECTIONS[1],
      stages,
      ["## 1. Fallback prose"]
    );
    expect(promptFallback.userPrompt).toContain("Fallback prose");
  });

  it("builds contract prompt including retry hint when previous parse failed", () => {
    const stages = createInitialStages();
    stages.idea.content = "Expense splitter app";
    const prompt = buildArchitectureContractPrompt(stages, "Use Postgres", "invalid JSON");
    expect(prompt.userPrompt).toContain("Use Postgres");
    expect(prompt.userPrompt).toContain("invalid JSON");
  });
});

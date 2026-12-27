import { z } from "zod";
import { StageData, StageId } from "./types";
import { StagePromptResult } from "./prompts-types";
import { buildContextFromPriorStages } from "./context";
import { stripThinkingTags } from "./sanitizer";

export const ArchitectureContractSchema = z.object({
  architecturalStyle: z.string().min(1),
  techStack: z
    .array(
      z.object({
        layer: z.string().min(1),
        technology: z.string().min(1),
        rationale: z.string().min(1),
      })
    )
    .min(1),
  components: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        responsibility: z.string().min(1),
        tech: z.string().min(1),
        ownsData: z.string().optional(),
      })
    )
    .min(1),
  entities: z
    .array(
      z.object({
        name: z.string().min(1),
        keyFields: z.array(z.string().min(1)).min(1),
        relationships: z.array(z.string()).optional(),
      })
    )
    .min(1),
  endpoints: z
    .array(
      z.object({
        method: z.string().min(1),
        path: z.string().min(1),
        summary: z.string().min(1),
        auth: z.string().optional(),
      })
    )
    .min(1),
  externalIntegrations: z
    .array(
      z.object({
        name: z.string().min(1),
        purpose: z.string().min(1),
      })
    )
    .optional(),
  nfrTargets: z
    .array(
      z.object({
        id: z.string().min(1),
        target: z.string().min(1),
      })
    )
    .optional(),
});

export type ArchitectureContract = z.infer<typeof ArchitectureContractSchema>;

export type ContractParseResult =
  | { ok: true; contract: ArchitectureContract }
  | { ok: false; error: string };

/**
 * Builds the compact prompt that produces the canonical Architecture Contract (JSON).
 * Every subsequent section reads this single source of truth so component IDs, entities,
 * tech choices, and API paths stay consistent across all 8 sections.
 */
export function buildArchitectureContractPrompt(
  stages: Record<StageId, StageData>,
  extraInstructions?: string,
  previousError?: string
): StagePromptResult {
  const systemPrompt = `You are a Principal Software Architect designing a canonical Architecture Contract before writing the full blueprint.
Output ONLY a single valid JSON object matching this exact structure (no markdown fences, no commentary, no preamble):
{
  "architecturalStyle": "string (e.g. Modular Monolith, Microservices, Serverless)",
  "techStack": [{ "layer": "string", "technology": "string", "rationale": "short string" }],
  "components": [{ "id": "PascalCaseId", "name": "Human Name", "responsibility": "short string", "tech": "string", "ownsData": "optional string" }],
  "entities": [{ "name": "table_or_collection", "keyFields": ["id", "..."], "relationships": ["User 1-N Order"] }],
  "endpoints": [{ "method": "GET|POST|PUT|PATCH|DELETE", "path": "/api/v1/...", "summary": "short string", "auth": "Public|JWT|Admin" }],
  "externalIntegrations": [{ "name": "string", "purpose": "short string" }],
  "nfrTargets": [{ "id": "NFR-01", "target": "short measurable target" }]
}

RULES:
- Keep every string concise so the entire JSON object stays compact (~600-900 tokens).
- Component "id" values must be alphanumeric PascalCase (safe for Mermaid node IDs).
- Cover 5-8 core components, 5-8 core entities, and 8-15 key endpoints aligned with the requirements.
- Output strictly valid JSON with double quotes and no trailing commas.`;

  const priorContext = buildContextFromPriorStages("architecture", stages);

  let userPrompt = "";
  if (priorContext) {
    userPrompt += `=== PRODUCT CONTEXT ===\n${priorContext}\n=== END PRODUCT CONTEXT ===\n\n`;
  }
  if (extraInstructions && extraInstructions.trim()) {
    userPrompt += `User guidance:\n${extraInstructions.trim()}\n\n`;
  }
  if (previousError) {
    userPrompt += `Your previous output could not be parsed (${previousError}). Return ONLY a valid JSON object matching the schema above.\n\n`;
  }
  userPrompt += `Generate the canonical Architecture Contract JSON now.`;

  return { systemPrompt, userPrompt };
}

/**
 * Parses and validates an Architecture Contract from raw LLM output.
 * Handles thinking tags, optional ```json fences, and leading/trailing prose around the JSON object.
 */
export function parseArchitectureContract(raw: string): ContractParseResult {
  let cleaned = stripThinkingTags(raw || "").trim();
  if (!cleaned) {
    return { ok: false, error: "empty response" };
  }

  // Strip fenced code block if present.
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Extract outermost JSON object.
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return { ok: false, error: "no JSON object found in response" };
  }
  const jsonSlice = cleaned.slice(firstBrace, lastBrace + 1);

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch (err) {
    return { ok: false, error: `invalid JSON (${(err as Error).message})` };
  }

  const result = ArchitectureContractSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue ? issue.path.join(".") : "";
    return {
      ok: false,
      error: `schema mismatch${path ? ` at "${path}"` : ""}: ${issue?.message || "invalid contract"}`,
    };
  }

  return { ok: true, contract: result.data };
}

/**
 * Renders the contract as a compact canonical reference block injected into every section prompt.
 */
export function formatContractForPrompt(contract: ArchitectureContract): string {
  const lines: string[] = [];
  lines.push(`Architectural Style: ${contract.architecturalStyle}`);

  lines.push("\nTech Stack:");
  for (const s of contract.techStack) {
    lines.push(`- ${s.layer}: ${s.technology} (${s.rationale})`);
  }

  lines.push("\nComponents (use these exact IDs & names):");
  for (const c of contract.components) {
    const data = c.ownsData ? ` [owns: ${c.ownsData}]` : "";
    lines.push(`- ${c.id} (${c.name}): ${c.tech} — ${c.responsibility}${data}`);
  }

  lines.push("\nEntities (use these exact names & key fields):");
  for (const e of contract.entities) {
    const rels = e.relationships?.length ? ` | rels: ${e.relationships.join("; ")}` : "";
    lines.push(`- ${e.name}: [${e.keyFields.join(", ")}]${rels}`);
  }

  lines.push("\nAPI Endpoints (use these exact methods & paths):");
  for (const ep of contract.endpoints) {
    const auth = ep.auth ? ` [${ep.auth}]` : "";
    lines.push(`- ${ep.method.toUpperCase()} ${ep.path}${auth}: ${ep.summary}`);
  }

  if (contract.externalIntegrations?.length) {
    lines.push("\nExternal Integrations:");
    for (const ext of contract.externalIntegrations) {
      lines.push(`- ${ext.name}: ${ext.purpose}`);
    }
  }

  if (contract.nfrTargets?.length) {
    lines.push("\nNFR Targets:");
    for (const nfr of contract.nfrTargets) {
      lines.push(`- ${nfr.id}: ${nfr.target}`);
    }
  }

  return lines.join("\n");
}

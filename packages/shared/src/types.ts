import { z } from "zod";

export const STAGE_IDS = [
  "idea",
  "requirements",
  "architecture",
  "planning",
  "testing",
  "deployment",
] as const;

export type StageId = (typeof STAGE_IDS)[number];

export const STAGE_METADATA: Record<StageId, { title: string; filename: string; order: number }> = {
  idea: { title: "1. Idea Generation", filename: "01-idea.md", order: 1 },
  requirements: { title: "2. Requirements Engineering", filename: "02-requirements.md", order: 2 },
  architecture: { title: "3. Architecture Design", filename: "03-architecture.md", order: 3 },
  planning: { title: "4. Implementation Planning", filename: "04-tasks.md", order: 4 },
  testing: { title: "5. Testing & Acceptance", filename: "05-tests.md", order: 5 },
  deployment: { title: "6. Deployment & Release", filename: "06-deployment.md", order: 6 },
};

export const StageStatusSchema = z.enum(["not_started", "in_progress", "approved"]);
export type StageStatus = z.infer<typeof StageStatusSchema>;

export const StageDataSchema = z.object({
  id: z.enum(STAGE_IDS),
  title: z.string(),
  filename: z.string(),
  content: z.string(),
  status: StageStatusSchema,
  lastModified: z.number().optional(),
});
export type StageData = z.infer<typeof StageDataSchema>;

export const AIProviderTypeSchema = z.enum([
  "vscode-lm",
  "ollama",
  "openai",
  "gemini",
  "anthropic",
  "custom",
]);
export type AIProviderType = z.infer<typeof AIProviderTypeSchema>;

/**
 * Validates that an endpoint URL is secure.
 * Remote endpoints MUST use HTTPS.
 * Plain HTTP is restricted strictly to local machine loopback (localhost, 127.0.0.1, [::1]).
 */
export function isValidBaseUrl(urlStr?: string): boolean {
  if (!urlStr || !urlStr.trim()) return true;
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol === "https:") {
      return true;
    }
    if (parsed.protocol === "http:") {
      const hostname = parsed.hostname.toLowerCase();
      return (
        hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "[::1]" ||
        hostname === "::1" ||
        hostname.endsWith(".local")
      );
    }
    return false;
  } catch {
    return false;
  }
}

export const FORBIDDEN_HEADER_NAMES = new Set([
  "authorization",
  "x-api-key",
  "proxy-authorization",
  "host",
  "cookie",
  "set-cookie",
]);

export function sanitizeCustomHeaders(
  headers?: Record<string, string>
): Record<string, string> | undefined {
  if (!headers) return undefined;
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!FORBIDDEN_HEADER_NAMES.has(key.toLowerCase().trim())) {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export const AISettingsSchema = z.object({
  provider: AIProviderTypeSchema.default("vscode-lm"),
  model: z.string().optional(),
  apiKey: z.string().optional(),
  hasApiKey: z.boolean().optional(),
  clearApiKey: z.boolean().optional(),
  baseUrl: z.string().optional().refine(isValidBaseUrl, {
    message:
      "Remote endpoints must use HTTPS. Plain HTTP is only permitted for localhost or loopback addresses.",
  }),
  customHeaders: z.record(z.string(), z.string()).optional(),
});
export type AISettings = z.infer<typeof AISettingsSchema>;

export const AIDLCStateSchema = z.object({
  activeStageId: z.enum(STAGE_IDS).default("idea"),
  stages: z.record(z.enum(STAGE_IDS), StageDataSchema),
  settings: AISettingsSchema.default({ provider: "vscode-lm" }),
  lastSaved: z.number().optional(),
});
export type AIDLCState = z.infer<typeof AIDLCStateSchema>;

export function createInitialStages(): Record<StageId, StageData> {
  return {
    idea: {
      id: "idea",
      title: STAGE_METADATA.idea.title,
      filename: STAGE_METADATA.idea.filename,
      content: "",
      status: "not_started",
    },
    requirements: {
      id: "requirements",
      title: STAGE_METADATA.requirements.title,
      filename: STAGE_METADATA.requirements.filename,
      content: "",
      status: "not_started",
    },
    architecture: {
      id: "architecture",
      title: STAGE_METADATA.architecture.title,
      filename: STAGE_METADATA.architecture.filename,
      content: "",
      status: "not_started",
    },
    planning: {
      id: "planning",
      title: STAGE_METADATA.planning.title,
      filename: STAGE_METADATA.planning.filename,
      content: "",
      status: "not_started",
    },
    testing: {
      id: "testing",
      title: STAGE_METADATA.testing.title,
      filename: STAGE_METADATA.testing.filename,
      content: "",
      status: "not_started",
    },
    deployment: {
      id: "deployment",
      title: STAGE_METADATA.deployment.title,
      filename: STAGE_METADATA.deployment.filename,
      content: "",
      status: "not_started",
    },
  };
}

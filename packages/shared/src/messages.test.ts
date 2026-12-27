import { describe, it, expect } from "vitest";
import {
  safeParseWebviewMessage,
  safeParseExtensionMessage,
  createInitialStages,
  buildContextFromPriorStages,
  buildStagePrompt,
  isValidBaseUrl,
  sanitizeCustomHeaders,
  STAGE_IDS,
} from "./index";

describe("AIDLC Shared Library", () => {
  it("should initialize 6 distinct stages", () => {
    const stages = createInitialStages();
    expect(Object.keys(stages)).toEqual(STAGE_IDS);
    expect(stages.idea.title).toContain("Idea");
    expect(stages.architecture.filename).toBe("03-architecture.md");
  });

  it("should chain context from prior approved stages", () => {
    const stages = createInitialStages();
    stages.idea.content = "Building an AI-driven markdown orchestrator";
    stages.requirements.content = "[FR-01] Must parse markdown AST";

    const contextForArchitecture = buildContextFromPriorStages("architecture", stages);
    expect(contextForArchitecture).toContain("Building an AI-driven markdown orchestrator");
    expect(contextForArchitecture).toContain("[FR-01] Must parse markdown AST");
  });

  it("should build prompt with Mermaid instructions for architecture", () => {
    const stages = createInitialStages();
    stages.idea.content = "E-commerce platform";
    const { systemPrompt, userPrompt } = buildStagePrompt("architecture", stages, "Use microservices");

    expect(systemPrompt).toContain('Mermaid "flowchart TD" diagram');
    expect(userPrompt).toContain("Use microservices");
    expect(userPrompt).toContain("E-commerce platform");
  });

  it("should validate GENERATE_STAGE_REQUEST messages", () => {
    const msg = {
      type: "GENERATE_STAGE_REQUEST",
      payload: { stageId: "architecture", extraInstructions: "Include caching layer" },
    };
    const res = safeParseWebviewMessage(msg);
    expect(res.success).toBe(true);
  });

  it("should validate SAVE_DOC_RESPONSE messages", () => {
    const msg = {
      type: "SAVE_DOC_RESPONSE",
      payload: {
        stageId: "requirements",
        filePath: "docs/aidlc/02-requirements.md",
        success: true,
      },
    };
    const res = safeParseExtensionMessage(msg);
    expect(res.success).toBe(true);
  });

  it("should enforce HTTPS for remote URLs and allow HTTP only for localhost/loopback", () => {
    expect(isValidBaseUrl("https://api.openai.com/v1")).toBe(true);
    expect(isValidBaseUrl("https://api.deepseek.com/v1")).toBe(true);
    expect(isValidBaseUrl("http://localhost:11434")).toBe(true);
    expect(isValidBaseUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isValidBaseUrl("http://[::1]:1234/v1")).toBe(true);
    // Insecure remote HTTP endpoints must be rejected
    expect(isValidBaseUrl("http://api.openai.com/v1")).toBe(false);
    expect(isValidBaseUrl("http://malicious-site.example/v1")).toBe(false);
    expect(isValidBaseUrl("ftp://localhost:11434")).toBe(false);
    expect(isValidBaseUrl("javascript:alert(1)")).toBe(false);
  });

  it("should strip forbidden headers that could hijack authentication or host routing", () => {
    const headers = {
      "Authorization": "Bearer stolen",
      "x-api-key": "fake-key",
      "Host": "evil.com",
      "X-Custom-Model-Version": "1.0",
      "User-Agent": "TestClient",
    };
    const sanitized = sanitizeCustomHeaders(headers);
    expect(sanitized).toBeDefined();
    expect(sanitized!["Authorization"]).toBeUndefined();
    expect(sanitized!["x-api-key"]).toBeUndefined();
    expect(sanitized!["Host"]).toBeUndefined();
    expect(sanitized!["X-Custom-Model-Version"]).toBe("1.0");
    expect(sanitized!["User-Agent"]).toBe("TestClient");
  });
});

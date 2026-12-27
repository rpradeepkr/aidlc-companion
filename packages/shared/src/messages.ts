import { z } from "zod";
import {
  STAGE_IDS,
  StageStatusSchema,
  AISettingsSchema,
  AIDLCStateSchema,
} from "./types";

// External link request (webview cannot reliably open URLs itself)
export const OpenExternalRequestSchema = z.object({
  type: z.literal("OPEN_EXTERNAL_REQUEST"),
  payload: z.object({
    url: z.string().url(),
  }),
});

// State Management Schemas
export const RequestInitStateMessageSchema = z.object({
  type: z.literal("REQUEST_INIT_STATE"),
});

export const InitStateMessageSchema = z.object({
  type: z.literal("INIT_STATE"),
  payload: z.object({
    state: z.record(z.string(), z.unknown()),
  }),
});

export const SaveStateMessageSchema = z.object({
  type: z.literal("SAVE_STATE"),
  payload: z.object({
    state: z.record(z.string(), z.unknown()),
  }),
});

// AI Generation IPC Schemas
export const GenerateStageRequestSchema = z.object({
  type: z.literal("GENERATE_STAGE_REQUEST"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    extraInstructions: z.string().optional(),
  }),
});

export const GenerateStageChunkSchema = z.object({
  type: z.literal("GENERATE_STAGE_CHUNK"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    chunk: z.string(),
  }),
});

export const GenerateStageCompleteSchema = z.object({
  type: z.literal("GENERATE_STAGE_COMPLETE"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    fullContent: z.string(),
  }),
});

export const GenerateStageErrorSchema = z.object({
  type: z.literal("GENERATE_STAGE_ERROR"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    error: z.string(),
  }),
});

// Human-readable progress for multi-step generation (e.g. "Section 3/8 – Components").
export const GenerateStageProgressSchema = z.object({
  type: z.literal("GENERATE_STAGE_PROGRESS"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    message: z.string(),
    step: z.number().optional(),
    totalSteps: z.number().optional(),
  }),
});

// Authoritative replacement of the streamed content (after normalization / continuation merges).
export const GenerateStageSyncSchema = z.object({
  type: z.literal("GENERATE_STAGE_SYNC"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    content: z.string(),
  }),
});

// Markdown File Export Schemas (docs/aidlc/*.md)
export const SaveDocRequestSchema = z.object({
  type: z.literal("SAVE_DOC_REQUEST"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    content: z.string(),
  }),
});

export const SaveDocResponseSchema = z.object({
  type: z.literal("SAVE_DOC_RESPONSE"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    filePath: z.string(),
    success: z.boolean(),
    error: z.string().optional(),
  }),
});

// Stage State Update Schemas
export const UpdateStageStateSchema = z.object({
  type: z.literal("UPDATE_STAGE_STATE"),
  payload: z.object({
    stageId: z.enum(STAGE_IDS),
    updates: z.object({
      content: z.string().optional(),
      status: StageStatusSchema.optional(),
    }),
  }),
});

// Version / Idea Management Schemas (minimal: New Idea + Switch)
export const CreateNewVersionRequestSchema = z.object({
  type: z.literal("CREATE_NEW_VERSION_REQUEST"),
  payload: z
    .object({
      title: z.string().optional(),
    })
    .optional(),
});

export const SwitchVersionRequestSchema = z.object({
  type: z.literal("SWITCH_VERSION_REQUEST"),
  payload: z.object({
    versionId: z.string().min(1),
  }),
});

export const SaveVersionSnapshotRequestSchema = z.object({
  type: z.literal("SAVE_VERSION_SNAPSHOT_REQUEST"),
});

export const VersionsUpdatedMessageSchema = z.object({
  type: z.literal("VERSIONS_UPDATED"),
  payload: z.object({
    activeVersionId: z.string().min(1),
    versions: z.array(z.record(z.string(), z.unknown())),
  }),
});

// Reset Workflow Schema
export const ResetWorkflowRequestSchema = z.object({
  type: z.literal("RESET_WORKFLOW_REQUEST"),
});

// Settings IPC Schemas
export const UpdateSettingsRequestSchema = z.object({
  type: z.literal("UPDATE_SETTINGS_REQUEST"),
  payload: z.object({
    settings: AISettingsSchema,
  }),
});

export const UpdateSettingsResponseSchema = z.object({
  type: z.literal("UPDATE_SETTINGS_RESPONSE"),
  payload: z.object({
    settings: AISettingsSchema,
  }),
});

// Test Connection Schemas
export const TestConnectionRequestSchema = z.object({
  type: z.literal("TEST_CONNECTION_REQUEST"),
  payload: z.object({
    settings: AISettingsSchema,
  }),
});

export const TestConnectionResponseSchema = z.object({
  type: z.literal("TEST_CONNECTION_RESPONSE"),
  payload: z.object({
    success: z.boolean(),
    message: z.string(),
    latencyMs: z.number().optional(),
  }),
});

// Discriminated Unions for Webview -> Extension Messages
export const WebviewToExtensionMessageSchema = z.discriminatedUnion("type", [
  OpenExternalRequestSchema,
  RequestInitStateMessageSchema,
  SaveStateMessageSchema,
  GenerateStageRequestSchema,
  SaveDocRequestSchema,
  UpdateStageStateSchema,
  ResetWorkflowRequestSchema,
  CreateNewVersionRequestSchema,
  SwitchVersionRequestSchema,
  SaveVersionSnapshotRequestSchema,
  UpdateSettingsRequestSchema,
  TestConnectionRequestSchema,
]);

// Discriminated Unions for Extension -> Webview Messages
export const ExtensionToWebviewMessageSchema = z.discriminatedUnion("type", [
  InitStateMessageSchema,
  GenerateStageChunkSchema,
  GenerateStageCompleteSchema,
  GenerateStageErrorSchema,
  GenerateStageProgressSchema,
  GenerateStageSyncSchema,
  SaveDocResponseSchema,
  VersionsUpdatedMessageSchema,
  UpdateSettingsResponseSchema,
  TestConnectionResponseSchema,
]);

// Combined Union
export const AnyMessageSchema = z.union([
  WebviewToExtensionMessageSchema,
  ExtensionToWebviewMessageSchema,
]);

// TypeScript Types
export type OpenExternalRequest = z.infer<typeof OpenExternalRequestSchema>;
export type RequestInitStateMessage = z.infer<typeof RequestInitStateMessageSchema>;
export type InitStateMessage = z.infer<typeof InitStateMessageSchema>;
export type SaveStateMessage = z.infer<typeof SaveStateMessageSchema>;
export type GenerateStageRequest = z.infer<typeof GenerateStageRequestSchema>;
export type GenerateStageChunk = z.infer<typeof GenerateStageChunkSchema>;
export type GenerateStageComplete = z.infer<typeof GenerateStageCompleteSchema>;
export type GenerateStageError = z.infer<typeof GenerateStageErrorSchema>;
export type GenerateStageProgress = z.infer<typeof GenerateStageProgressSchema>;
export type GenerateStageSync = z.infer<typeof GenerateStageSyncSchema>;
export type SaveDocRequest = z.infer<typeof SaveDocRequestSchema>;
export type SaveDocResponse = z.infer<typeof SaveDocResponseSchema>;
export type UpdateStageState = z.infer<typeof UpdateStageStateSchema>;
export type ResetWorkflowRequest = z.infer<typeof ResetWorkflowRequestSchema>;
export type CreateNewVersionRequest = z.infer<typeof CreateNewVersionRequestSchema>;
export type SwitchVersionRequest = z.infer<typeof SwitchVersionRequestSchema>;
export type SaveVersionSnapshotRequest = z.infer<typeof SaveVersionSnapshotRequestSchema>;
export type VersionsUpdatedMessage = z.infer<typeof VersionsUpdatedMessageSchema>;
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;
export type UpdateSettingsResponse = z.infer<typeof UpdateSettingsResponseSchema>;
export type TestConnectionRequest = z.infer<typeof TestConnectionRequestSchema>;
export type TestConnectionResponse = z.infer<typeof TestConnectionResponseSchema>;

export type WebviewToExtensionMessage = z.infer<typeof WebviewToExtensionMessageSchema>;
export type ExtensionToWebviewMessage = z.infer<typeof ExtensionToWebviewMessageSchema>;
export type AnyMessage = z.infer<typeof AnyMessageSchema>;

// Helper Validation Functions
export function parseWebviewMessage(data: unknown): WebviewToExtensionMessage {
  return WebviewToExtensionMessageSchema.parse(data);
}

export function parseExtensionMessage(data: unknown): ExtensionToWebviewMessage {
  return ExtensionToWebviewMessageSchema.parse(data);
}

export function safeParseWebviewMessage(data: unknown) {
  return WebviewToExtensionMessageSchema.safeParse(data);
}

export function safeParseExtensionMessage(data: unknown) {
  return ExtensionToWebviewMessageSchema.safeParse(data);
}

import * as vscode from "vscode";
import {
  StagePromptResult,
  buildContinuationPrompt,
  looksTruncated,
  mergeContinuation,
  trimToLastCompleteLine,
} from "@aidlc/shared";
import { FinishReason, IAIProvider } from "../ai/types";
import { log } from "../../logger";

export interface GenerationConfig {
  /** Output-token budget per AI request (per architecture section). */
  maxOutputTokens: number;
  /** How many times a truncated response may be continued. */
  maxContinuations: number;
  /** Time allowed until the first byte of a response arrives. */
  timeoutMs: number;
  /** Max silence between streamed chunks. */
  idleTimeoutMs: number;
  /** Ollama context window (prompt + output tokens). */
  ollamaContextWindow: number;
}

export function getGenerationConfig(): GenerationConfig {
  const cfg = vscode.workspace.getConfiguration("aidlc");
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
  return {
    maxOutputTokens: clamp(cfg.get<number>("generation.maxOutputTokens", 8192), 1024, 131072),
    maxContinuations: clamp(cfg.get<number>("generation.maxContinuations", 3), 0, 10),
    timeoutMs: clamp(cfg.get<number>("generation.requestTimeoutSeconds", 300), 30, 1800) * 1000,
    idleTimeoutMs: clamp(cfg.get<number>("generation.idleTimeoutSeconds", 120), 15, 900) * 1000,
    ollamaContextWindow: clamp(cfg.get<number>("ollama.contextWindow", 16384), 2048, 262144),
  };
}

export interface CompletionResult {
  text: string;
  finishReason: FinishReason;
  continuations: number;
  /** True if the response is still cut off after all allowed continuations. */
  truncated: boolean;
}

/**
 * Runs a streaming generation and transparently continues it whenever the model stops because of
 * the output-token limit (reported finish reason) or the text visibly ends mid-structure (heuristic).
 */
export async function generateWithContinuation(
  provider: IAIProvider,
  prompt: StagePromptResult,
  onChunk: (chunk: string) => void,
  config: GenerationConfig,
  onProgress?: (message: string) => void
): Promise<CompletionResult> {
  const state: { reason: FinishReason } = { reason: "unknown" };
  const options = () => ({
    maxTokens: config.maxOutputTokens,
    timeoutMs: config.timeoutMs,
    idleTimeoutMs: config.idleTimeoutMs,
    onFinishReason: (r: FinishReason) => {
      state.reason = r;
    },
  });

  let text = await provider.generateStream(prompt.systemPrompt, prompt.userPrompt, onChunk, options());

  const isCut = () =>
    state.reason === "length" || (state.reason === "unknown" && looksTruncated(text));

  let continuations = 0;
  while (text.trim() && isCut() && continuations < config.maxContinuations) {
    continuations++;
    log.info(
      `[Generation] Response cut off (reason: ${state.reason}); requesting continuation ${continuations}/${config.maxContinuations}.`
    );
    onProgress?.(`output limit reached, continuing (${continuations}/${config.maxContinuations})…`);

    const base = trimToLastCompleteLine(text);
    const continuationPrompt = buildContinuationPrompt(prompt, base);
    state.reason = "unknown";
    const more = await provider.generateStream(
      continuationPrompt.systemPrompt,
      continuationPrompt.userPrompt,
      onChunk,
      options()
    );

    const merged = mergeContinuation(base, more);
    if (merged.trim() === base.trim()) {
      // The model reports nothing more to add.
      text = base;
      state.reason = "stop";
      break;
    }
    text = merged;
  }

  const truncated = isCut();
  if (truncated) {
    log.warn(`[Generation] Response still truncated after ${continuations} continuation(s).`);
  }
  return { text, finishReason: state.reason, continuations, truncated };
}

/** Errors for which retrying or continuing with further requests is pointless. */
export function isFatalGenerationError(err: unknown): boolean {
  const msg = (err as Error)?.message || String(err);
  return /\((401|403)\)|api key|unauthori[sz]ed|forbidden|No language models|not available in this VS Code|Invalid .*endpoint/i.test(
    msg
  );
}

/**
 * Why a model stopped producing output.
 * - "stop": natural end of response.
 * - "length": output token limit reached (response is truncated).
 * - "unknown": provider did not report a reason (e.g. VS Code LM API).
 */
export type FinishReason = "stop" | "length" | "unknown";

export interface GenerateOptions {
  maxTokens?: number;
  timeoutMs?: number;
  idleTimeoutMs?: number;
  /** Invoked once the provider knows why generation ended. */
  onFinishReason?: (reason: FinishReason) => void;
}

export interface IAIProvider {
  name: string;
  generateStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    options?: GenerateOptions
  ): Promise<string>;
}

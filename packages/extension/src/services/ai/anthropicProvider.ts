import { IAIProvider, GenerateOptions, FinishReason } from "./types";
import { StreamThinkingFilter, isValidBaseUrl } from "@aidlc/shared";

export class AnthropicProvider implements IAIProvider {
  public readonly name = "Anthropic Claude API";
  private readonly _apiKey: string;
  private readonly _model: string;
  private readonly _baseUrl: string;

  constructor(apiKey: string, model?: string, baseUrl?: string) {
    this._apiKey = apiKey;
    this._model = model || "claude-3-5-sonnet-20241022";
    this._baseUrl = baseUrl || "https://api.anthropic.com";
  }

  public async generateStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    options?: GenerateOptions
  ): Promise<string> {
    if (!this._apiKey) {
      throw new Error("Anthropic API key is required. Please set it in AIDLC Settings.");
    }

    const initialTimeoutMs = options?.timeoutMs || 180000;
    const idleTimeoutMs = options?.idleTimeoutMs || 60000;
    const maxTokens = options?.maxTokens || 8192;

    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const resetTimer = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort(new Error(`Anthropic API connection timed out after ${ms}ms of inactivity.`));
      }, ms);
    };

    resetTimer(initialTimeoutMs);
    const base = this._baseUrl.replace(/\/+$/, "");
    if (!isValidBaseUrl(base)) {
      throw new Error(
        `Invalid Anthropic endpoint URL "${base}". Remote endpoints must use HTTPS.`
      );
    }
    const url = `${base}/v1/messages`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this._apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this._model,
          max_tokens: maxTokens,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
          stream: true,
        }),
      });
    } catch (err: unknown) {
      if (timer) clearTimeout(timer);
      throw new Error(
        `Failed to reach Anthropic endpoint. Details: ${(err as Error).message}`
      );
    }

    if (!response.ok) {
      if (timer) clearTimeout(timer);
      const err = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${err}`);
    }

    if (!response.body) {
      if (timer) clearTimeout(timer);
      throw new Error("No response stream from Anthropic API");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const filter = new StreamThinkingFilter();
    let fullText = "";
    let buffer = "";
    let finishReason: FinishReason = "unknown";

    try {
      while (true) {
        resetTimer(idleTimeoutMs);
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const clean = line.replace(/^data:\s*/, "").trim();
          if (!clean) continue;
          try {
            const parsed = JSON.parse(clean);
            if (parsed.type === "content_block_delta" && parsed.delta?.text) {
              const sanitized = filter.processChunk(parsed.delta.text);
              if (sanitized) {
                fullText += sanitized;
                onChunk(sanitized);
              }
            } else if (parsed.type === "message_delta" && parsed.delta?.stop_reason) {
              finishReason = parsed.delta.stop_reason === "max_tokens" ? "length" : "stop";
            } else if (parsed.type === "message_stop") {
              break;
            }
          } catch {
            // ignore partial json
          }
        }
      }

      // Flush TextDecoder and process any trailing line in buffer
      const trailing = decoder.decode();
      if (trailing) {
        buffer += trailing;
      }
      if (buffer.trim()) {
        const clean = buffer.replace(/^data:\s*/, "").trim();
        if (clean) {
          try {
            const parsed = JSON.parse(clean);
            if (parsed.type === "content_block_delta" && parsed.delta?.text) {
              const sanitized = filter.processChunk(parsed.delta.text);
              if (sanitized) {
                fullText += sanitized;
                onChunk(sanitized);
              }
            }
          } catch {}
        }
      }

      const rem = filter.flush();
      if (rem) {
        fullText += rem;
        onChunk(rem);
      }
    } finally {
      if (timer) clearTimeout(timer);
    }

    options?.onFinishReason?.(finishReason);
    return fullText;
  }
}

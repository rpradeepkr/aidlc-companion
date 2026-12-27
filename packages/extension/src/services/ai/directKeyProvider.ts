import { IAIProvider, GenerateOptions, FinishReason } from "./types";
import { StreamThinkingFilter, isValidBaseUrl, sanitizeCustomHeaders } from "@aidlc/shared";
import { log } from "../../logger";

export class DirectKeyProvider implements IAIProvider {
  public readonly name: string;
  private readonly _apiKey: string;
  private readonly _provider: "openai" | "gemini" | "custom";
  private readonly _model: string;
  private readonly _baseUrl?: string;
  private readonly _customHeaders?: Record<string, string>;

  constructor(
    provider: "openai" | "gemini" | "custom",
    apiKey: string,
    model?: string,
    baseUrl?: string,
    customHeaders?: Record<string, string>
  ) {
    this._provider = provider;
    this._apiKey = apiKey;
    this._baseUrl = baseUrl;
    this._customHeaders = sanitizeCustomHeaders(customHeaders);

    if (provider === "gemini") {
      this.name = "Google Gemini API";
      this._model = model || "gemini-1.5-flash";
    } else if (provider === "custom") {
      this.name = baseUrl?.includes("nvidia.com") ? "NVIDIA NIM" : "Custom / Other Vendor Endpoint";
      if (!model || model.trim() === "") {
        this._model = baseUrl?.includes("nvidia.com") ? "meta/llama-3.1-70b-instruct" : "gpt-4o-mini";
      } else {
        this._model = model.trim();
      }
    } else {
      this.name = "OpenAI Compatible API";
      this._model = model?.trim() || "gpt-4o-mini";
    }
  }

  public async generateStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    options?: GenerateOptions
  ): Promise<string> {
    if (this._provider === "gemini") {
      if (!this._apiKey) {
        throw new Error("Gemini API key is required. Please set it in AIDLC Settings.");
      }
      return this._generateGeminiStream(systemPrompt, userPrompt, onChunk, options);
    } else {
      return this._generateOpenAICompatibleStream(systemPrompt, userPrompt, onChunk, options);
    }
  }

  private async _generateGeminiStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    options?: GenerateOptions
  ): Promise<string> {
    const initialTimeoutMs = options?.timeoutMs || 180000;
    const idleTimeoutMs = options?.idleTimeoutMs || 60000;
    const maxTokens = options?.maxTokens || 8192;

    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const resetTimer = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort(new Error(`Gemini API connection timed out after ${ms}ms of inactivity.`));
      }, ms);
    };

    resetTimer(initialTimeoutMs);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this._model)}:streamGenerateContent?alt=sse`;
    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        maxOutputTokens: maxTokens,
      },
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this._apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
    } catch (err: unknown) {
      if (timer) clearTimeout(timer);
      throw new Error(`Failed to connect to Gemini API. Details: ${(err as Error).message}`);
    }

    if (!response.ok) {
      if (timer) clearTimeout(timer);
      const err = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${err}`);
    }

    if (!response.body) {
      if (timer) clearTimeout(timer);
      throw new Error("No response stream from Gemini API");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const filter = new StreamThinkingFilter();
    let fullText = "";
    let buffer = "";
    let finishReason: FinishReason = "unknown";

    // Gemini can split a candidate into several parts (and thinking models emit `thought: true` parts).
    const handleGeminiEvent = (raw: string) => {
      const clean = raw.replace(/^data:\s*/, "").trim();
      if (!clean || clean === "[DONE]") return;
      try {
        const parsed = JSON.parse(clean);
        const candidate = parsed?.candidates?.[0];
        const parts: Array<{ text?: string; thought?: boolean }> = candidate?.content?.parts || [];
        for (const part of parts) {
          if (part && !part.thought && part.text) {
            const sanitized = filter.processChunk(part.text);
            if (sanitized) {
              fullText += sanitized;
              onChunk(sanitized);
            }
          }
        }
        if (candidate?.finishReason) {
          finishReason = candidate.finishReason === "MAX_TOKENS" ? "length" : "stop";
          if (finishReason === "length") {
            log.warn(`[AIDLC DirectKeyProvider] Gemini output hit maxOutputTokens (${maxTokens}).`);
          }
        }
      } catch {
        // ignore partial
      }
    };

    try {
      while (true) {
        resetTimer(idleTimeoutMs);
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          handleGeminiEvent(line);
        }
      }

      // Gemini trailing buffer flush
      const trailing = decoder.decode();
      if (trailing) {
        buffer += trailing;
      }
      if (buffer.trim()) {
        handleGeminiEvent(buffer);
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

  private async _generateOpenAICompatibleStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    options?: GenerateOptions
  ): Promise<string> {
    const initialTimeoutMs = options?.timeoutMs || 180000;
    const idleTimeoutMs = options?.idleTimeoutMs || 60000;
    const maxTokens = options?.maxTokens || 8192;

    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const resetTimer = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort(new Error(`API connection timed out after ${ms}ms of inactivity.`));
      }, ms);
    };

    resetTimer(initialTimeoutMs);

    const defaultBaseUrl = "https://api.openai.com/v1";
    const base = (this._baseUrl || defaultBaseUrl).trim().replace(/\/+$/, "");

    if (!isValidBaseUrl(base)) {
      throw new Error(
        `Invalid API endpoint URL "${base}". Remote endpoints must use HTTPS.`
      );
    }

    let url = base;
    if (!url.endsWith("/chat/completions")) {
      url = `${base}/chat/completions`;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
      ...(this._customHeaders || {}),
    };

    if (this._apiKey) {
      headers["Authorization"] = `Bearer ${this._apiKey}`;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: this._model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: maxTokens,
          stream: true,
        }),
      });
    } catch (err: unknown) {
      if (timer) clearTimeout(timer);
      throw new Error(
        `Failed to reach API endpoint at ${url}. Check your Base URL and network connection. Details: ${(err as Error).message}`
      );
    }

    if (!response.ok) {
      if (timer) clearTimeout(timer);
      const err = await response.text();
      let hint = "";
      if (response.status === 404 && url.includes("nvidia.com")) {
        hint = ` Hint: NVIDIA NIM requires a valid fully-qualified model path (e.g. 'meta/llama-3.1-70b-instruct' or 'deepseek-ai/deepseek-v4.1-flash'). Ensure your API key has access.`;
      }
      throw new Error(`API error from ${url} (${response.status}): ${err}.${hint}`);
    }

    if (!response.body) {
      if (timer) clearTimeout(timer);
      throw new Error("No response stream from API endpoint");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const filter = new StreamThinkingFilter();
    let fullText = "";
    let buffer = "";
    let isStreamDone = false;
    let finishReason: FinishReason = "unknown";

    try {
      while (!isStreamDone) {
        resetTimer(idleTimeoutMs);
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const clean = line.replace(/^data:\s*/, "").trim();
          if (!clean) continue;

          // [DONE] marker signals stream completion - MUST break out
          if (clean === "[DONE]") {
            isStreamDone = true;
            break;
          }

          try {
            const parsed = JSON.parse(clean);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta;
            // CRITICAL: Do NOT fall back to delta.reasoning_content or delta.thought.
            // Those fields contain internal model reasoning tokens.
            const text = delta?.content ?? choice?.text;

            if (choice?.finish_reason === "length") {
              log.warn(
                `[AIDLC DirectKeyProvider] Model generation ended due to max_tokens limit (${maxTokens}).`
              );
            }
            if (choice?.finish_reason) {
              finishReason = choice.finish_reason === "length" ? "length" : "stop";
            }

            if (text) {
              const sanitized = filter.processChunk(text);
              if (sanitized) {
                fullText += sanitized;
                onChunk(sanitized);
              }
            }
          } catch {
            // ignore partial
          }
        }
      }

      // OpenAI-compatible trailing buffer flush
      const trailing = decoder.decode();
      if (trailing) {
        buffer += trailing;
      }
      if (buffer.trim()) {
        const clean = buffer.replace(/^data:\s*/, "").trim();
        if (clean && clean !== "[DONE]") {
          try {
            const parsed = JSON.parse(clean);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta;
            const text = delta?.content ?? choice?.text;
            if (choice?.finish_reason) {
              finishReason = choice.finish_reason === "length" ? "length" : "stop";
            }
            if (text) {
              const sanitized = filter.processChunk(text);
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

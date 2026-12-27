import { IAIProvider, GenerateOptions, FinishReason } from "./types";
import { StreamThinkingFilter, isValidBaseUrl } from "@aidlc/shared";

export class OllamaProvider implements IAIProvider {
  public readonly name = "Local Ollama";
  private readonly _baseUrl: string;
  private readonly _model: string;
  private readonly _contextWindow: number;

  constructor(baseUrl = "http://localhost:11434", model = "llama3", contextWindow = 16384) {
    this._baseUrl = baseUrl.replace(/\/+$/, "");
    this._model = model;
    this._contextWindow = contextWindow;
  }

  public async generateStream(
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
        controller.abort(new Error(`Ollama connection timed out after ${ms}ms of inactivity.`));
      }, ms);
    };

    resetTimer(initialTimeoutMs);
    const base = this._baseUrl.replace(/\/+$/, "");
    if (!isValidBaseUrl(base)) {
      throw new Error(
        `Invalid Ollama endpoint URL "${base}". Ollama endpoints must be local (e.g. http://localhost:11434).`
      );
    }
    const url = `${base}/api/generate`;
    const prompt = `${systemPrompt}\n\n---\n\n${userPrompt}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: this._model,
          prompt,
          stream: true,
          options: {
            num_predict: maxTokens,
            // Ollama defaults to a small context window and silently drops prompt tokens beyond it.
            num_ctx: this._contextWindow,
          },
        }),
      });
    } catch (err: unknown) {
      if (timer) clearTimeout(timer);
      throw new Error(
        `Failed to connect to local Ollama at ${this._baseUrl}. Ensure Ollama is running ('ollama serve'). Details: ${(err as Error).message}`
      );
    }

    if (!response.ok) {
      if (timer) clearTimeout(timer);
      const err = await response.text();
      throw new Error(`Ollama returned status ${response.status}: ${err}`);
    }

    if (!response.body) {
      if (timer) clearTimeout(timer);
      throw new Error("No response stream received from Ollama.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const filter = new StreamThinkingFilter();
    let fullText = "";
    let buffer = "";
    let finishReason: FinishReason = "unknown";

    const handleLine = (line: string) => {
      if (!line.trim()) return;
      try {
        const parsed = JSON.parse(line);
        if (parsed.response) {
          const sanitized = filter.processChunk(parsed.response);
          if (sanitized) {
            fullText += sanitized;
            onChunk(sanitized);
          }
        }
        if (parsed.done) {
          finishReason = parsed.done_reason === "length" ? "length" : "stop";
        }
      } catch {
        // ignore incomplete json chunk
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
          handleLine(line);
        }
      }

      // Flush TextDecoder and process any trailing line in buffer
      const trailing = decoder.decode();
      if (trailing) {
        buffer += trailing;
      }
      if (buffer.trim()) {
        handleLine(buffer);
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

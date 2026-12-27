import { AISettings } from "@aidlc/shared";
import { IAIProvider } from "./types";
import { VsCodeLmProvider } from "./vscodeLmProvider";
import { OllamaProvider } from "./ollamaProvider";
import { DirectKeyProvider } from "./directKeyProvider";
import { AnthropicProvider } from "./anthropicProvider";

export interface ProviderOptions {
  /** Context window for local Ollama models (prompt + output tokens). */
  ollamaContextWindow?: number;
}

export class AIService {
  public static getProvider(settings: AISettings, options: ProviderOptions = {}): IAIProvider {
    switch (settings.provider) {
      case "ollama":
        return new OllamaProvider(settings.baseUrl, settings.model, options.ollamaContextWindow);
      case "anthropic":
        return new AnthropicProvider(settings.apiKey || "", settings.model, settings.baseUrl);
      case "gemini":
        return new DirectKeyProvider("gemini", settings.apiKey || "", settings.model);
      case "custom":
        return new DirectKeyProvider(
          "custom",
          settings.apiKey || "",
          settings.model,
          settings.baseUrl,
          settings.customHeaders
        );
      case "openai":
        return new DirectKeyProvider(
          "openai",
          settings.apiKey || "",
          settings.model,
          settings.baseUrl,
          settings.customHeaders
        );
      case "vscode-lm":
      default:
        return new VsCodeLmProvider(settings.model);
    }
  }
}

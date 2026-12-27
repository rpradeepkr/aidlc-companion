import * as vscode from "vscode";
import { IAIProvider, GenerateOptions } from "./types";
import { StreamThinkingFilter } from "@aidlc/shared";

export class VsCodeLmProvider implements IAIProvider {
  public readonly name = "VS Code Language Model API (Copilot)";
  private readonly _modelFamily: string;

  constructor(modelFamily = "gpt-4o") {
    this._modelFamily = modelFamily;
  }

  public async generateStream(
    systemPrompt: string,
    userPrompt: string,
    onChunk: (chunk: string) => void,
    _options?: GenerateOptions
  ): Promise<string> {
    if (!vscode.lm) {
      throw new Error(
        "VS Code Language Model API (vscode.lm) is not available in this VS Code version. Please update VS Code or switch to Ollama / API Key in Settings."
      );
    }

    let models = await vscode.lm.selectChatModels({ family: this._modelFamily });
    if (!models || models.length === 0) {
      models = await vscode.lm.selectChatModels();
    }

    if (!models || models.length === 0) {
      throw new Error(
        "No language models found in VS Code. Please make sure GitHub Copilot or a compatible language model extension is signed in, or switch provider to Ollama / API Key in AIDLC Settings."
      );
    }

    const model = models[0];
    const messages = [
      vscode.LanguageModelChatMessage.User(`${systemPrompt}\n\n---\n\n${userPrompt}`),
    ];

    const cts = new vscode.CancellationTokenSource();
    const timeoutMs = _options?.timeoutMs;
    const timer = timeoutMs ? setTimeout(() => cts.cancel(), timeoutMs) : undefined;

    try {
      const response = await model.sendRequest(messages, {}, cts.token);
      const filter = new StreamThinkingFilter();
      let fullText = "";

      for await (const fragment of response.text) {
        const sanitized = filter.processChunk(fragment);
        if (sanitized) {
          fullText += sanitized;
          onChunk(sanitized);
        }
      }

      const rem = filter.flush();
      if (rem) {
        fullText += rem;
        onChunk(rem);
      }

      // The VS Code LM API does not expose a finish reason; callers fall back to heuristics.
      _options?.onFinishReason?.("unknown");
      return fullText;
    } finally {
      if (timer) clearTimeout(timer);
      cts.dispose();
    }
  }
}

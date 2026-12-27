import type { WebviewApi } from "vscode-webview";
import type { WebviewToExtensionMessage } from "@aidlc/shared";

/**
 * Wrapper for the VS Code Webview API.
 * acquireVsCodeApi can only be invoked once per session.
 */
class VSCodeAPIWrapper {
  private readonly vsCodeApi: WebviewApi<unknown> | undefined;

  constructor() {
    if (typeof acquireVsCodeApi === "function") {
      this.vsCodeApi = acquireVsCodeApi();
    }
  }

  public postMessage(message: WebviewToExtensionMessage): void {
    if (this.vsCodeApi) {
      this.vsCodeApi.postMessage(message);
    } else {
      console.log("VS Code API not available. PostMessage mock:", message);
    }
  }

  public getState<T>(): T | undefined {
    if (this.vsCodeApi) {
      return this.vsCodeApi.getState() as T;
    }
    return undefined;
  }

  public setState<T>(state: T): void {
    if (this.vsCodeApi) {
      this.vsCodeApi.setState(state);
    }
  }
}

export const vscode = new VSCodeAPIWrapper();

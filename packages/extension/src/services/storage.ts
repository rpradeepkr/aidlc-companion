import * as vscode from "vscode";
import {
  AISettings,
  AIProviderType,
  AIDLCState,
  createInitialStages,
  isValidBaseUrl,
  sanitizeCustomHeaders,
  StageId,
  StageData,
} from "@aidlc/shared";
import { log } from "../logger";

export interface IStorageService {
  getState(): Promise<Record<string, unknown>>;
  getStateForWebview(): Promise<AIDLCState>;
  getEffectiveSettings(): Promise<AISettings>;
  getSettingsForWebview(): Promise<AISettings>;
  getApiKey(provider: AIProviderType, baseUrl?: string): Promise<string | undefined>;
  saveApiKey(provider: AIProviderType, apiKey: string, baseUrl?: string): Promise<void>;
  deleteApiKey(provider: AIProviderType, baseUrl?: string): Promise<void>;
  updateSettings(settings: AISettings): Promise<void>;
  saveState(state: Record<string, unknown>): Promise<void>;
  clearState(): Promise<void>;
}

export class StorageService implements IStorageService {
  private static readonly WORKSPACE_STATE_KEY = "aidlc.persistedState";
  private static readonly GLOBAL_SETTINGS_KEY = "aidlc.globalSettings";
  private static readonly SECRET_KEY_PREFIX = "aidlc.apiKey";
  private readonly _context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this._context = context;
  }

  /**
   * Generates a secure, isolated key identifier for SecretStorage per provider and endpoint.
   * Prevents credential leakage across different vendors or custom endpoints.
   */
  private _getSecretKey(provider: AIProviderType, baseUrl?: string): string {
    if (provider === "custom" && baseUrl) {
      try {
        const host = new URL(baseUrl).hostname.replace(/[^a-zA-Z0-9_.-]/g, "_");
        return `${StorageService.SECRET_KEY_PREFIX}.custom.${host}`;
      } catch {
        return `${StorageService.SECRET_KEY_PREFIX}.custom`;
      }
    }
    return `${StorageService.SECRET_KEY_PREFIX}.${provider}`;
  }

  /**
   * Retrieves the stored API key for a specific provider.
   */
  public async getApiKey(provider: AIProviderType, baseUrl?: string): Promise<string | undefined> {
    if (provider === "vscode-lm" || provider === "ollama") {
      return undefined;
    }
    const secretKey = this._getSecretKey(provider, baseUrl);
    try {
      const key = await this._context.secrets.get(secretKey);
      if (key && key.trim().length > 0) {
        return key.trim();
      }
      // Backward-compatibility fallback: check legacy single slot
      if (!key) {
        const legacyKey = await this._context.secrets.get(StorageService.SECRET_KEY_PREFIX);
        if (legacyKey && legacyKey.trim().length > 0) {
          return legacyKey.trim();
        }
      }
    } catch (err) {
      log.warn("[StorageService] Error reading from SecretStorage:", err);
    }
    return undefined;
  }

  /**
   * Stores an API key in encrypted SecretStorage isolated to the given provider.
   */
  public async saveApiKey(
    provider: AIProviderType,
    apiKey: string,
    baseUrl?: string
  ): Promise<void> {
    const secretKey = this._getSecretKey(provider, baseUrl);
    try {
      if (apiKey && apiKey.trim().length > 0) {
        await this._context.secrets.store(secretKey, apiKey.trim());
      } else {
        await this._context.secrets.delete(secretKey);
      }
    } catch (err) {
      log.warn("[StorageService] Error saving to SecretStorage:", err);
    }
  }

  /**
   * Deletes the API key for a specific provider from SecretStorage.
   */
  public async deleteApiKey(provider: AIProviderType, baseUrl?: string): Promise<void> {
    const secretKey = this._getSecretKey(provider, baseUrl);
    try {
      await this._context.secrets.delete(secretKey);
      // Also clear legacy slot if matching
      await this._context.secrets.delete(StorageService.SECRET_KEY_PREFIX);
    } catch (err) {
      log.warn("[StorageService] Error deleting from SecretStorage:", err);
    }
  }

  /**
   * Retrieves user AI settings from context.globalState (per-user, NOT workspace repo).
   * Strips any untrusted values and enforces HTTPS for remote endpoints.
   */
  public async getSettingsForWebview(): Promise<AISettings> {
    const raw = this._context.globalState.get<AISettings>(StorageService.GLOBAL_SETTINGS_KEY);
    const provider: AIProviderType = raw?.provider || "vscode-lm";
    const baseUrl = raw?.baseUrl && isValidBaseUrl(raw.baseUrl) ? raw.baseUrl : undefined;
    const model = raw?.model ? String(raw.model).trim() : undefined;
    const customHeaders = sanitizeCustomHeaders(raw?.customHeaders);

    const hasApiKey = !!(await this.getApiKey(provider, baseUrl));

    return {
      provider,
      model,
      baseUrl,
      customHeaders,
      hasApiKey,
      // CRITICAL: Plaintext apiKey is NEVER sent to the webview!
      apiKey: undefined,
    };
  }

  /**
   * Retrieves settings with the decrypted API key attached.
   * ONLY used internally within the Extension Host Node.js process for AI generation calls.
   */
  public async getEffectiveSettings(): Promise<AISettings> {
    const webviewSettings = await this.getSettingsForWebview();
    const apiKey = await this.getApiKey(webviewSettings.provider, webviewSettings.baseUrl);
    return {
      ...webviewSettings,
      apiKey,
    };
  }

  /**
   * Updates global AI provider settings and handles SecretStorage persistence securely.
   */
  public async updateSettings(settings: AISettings): Promise<void> {
    // 1. Handle API Key changes in SecretStorage
    if (settings.clearApiKey || settings.apiKey === "" || settings.apiKey === null) {
      await this.deleteApiKey(settings.provider, settings.baseUrl);
    } else if (typeof settings.apiKey === "string" && settings.apiKey.trim().length > 0) {
      await this.saveApiKey(settings.provider, settings.apiKey.trim(), settings.baseUrl);
    }

    // 2. Persist clean sanitized settings to context.globalState (NO apiKey stored in state)
    const sanitizedBaseUrl =
      settings.baseUrl && isValidBaseUrl(settings.baseUrl) ? settings.baseUrl.trim() : undefined;

    const cleanSettings: AISettings = {
      provider: settings.provider || "vscode-lm",
      model: settings.model ? settings.model.trim() : undefined,
      baseUrl: sanitizedBaseUrl,
      customHeaders: sanitizeCustomHeaders(settings.customHeaders),
    };

    await this._context.globalState.update(StorageService.GLOBAL_SETTINGS_KEY, cleanSettings);
  }

  /**
   * Retrieves state tailored for Webview hydration.
   * State is loaded from context.workspaceState (isolated from git and untrusted workspace files).
   */
  public async getStateForWebview(): Promise<AIDLCState> {
    const rawWorkspaceState =
      this._context.workspaceState.get<Record<string, unknown>>(
        StorageService.WORKSPACE_STATE_KEY
      ) || {};

    const stages =
      (rawWorkspaceState.stages as Record<StageId, StageData>) || createInitialStages();
    const activeStageId = (rawWorkspaceState.activeStageId as StageId) || "idea";
    const lastSaved = rawWorkspaceState.lastSaved as number | undefined;

    const settings = await this.getSettingsForWebview();

    return {
      activeStageId,
      stages,
      settings,
      lastSaved,
    };
  }

  /**
   * Legacy compatibility method: returns current state object.
   */
  public async getState(): Promise<Record<string, unknown>> {
    return (await this.getStateForWebview()) as unknown as Record<string, unknown>;
  }

  /**
   * Saves workspace-specific stage progress into context.workspaceState.
   * Does NOT write to any file inside the workspace repository, preventing accidental leaks.
   */
  public async saveState(state: Record<string, unknown>): Promise<void> {
    // If settings were included in state, route them through updateSettings
    if (state.settings && typeof state.settings === "object") {
      await this.updateSettings(state.settings as AISettings);
    }

    // Persist workspace-specific stage content and active tab
    const workspaceData = {
      activeStageId: state.activeStageId || "idea",
      stages: state.stages || createInitialStages(),
      lastSaved: Date.now(),
    };

    await this._context.workspaceState.update(
      StorageService.WORKSPACE_STATE_KEY,
      workspaceData
    );
  }

  /**
   * Clears workspace state and global secrets.
   */
  public async clearState(): Promise<void> {
    await this._context.workspaceState.update(StorageService.WORKSPACE_STATE_KEY, undefined);
    try {
      await this._context.secrets.delete(StorageService.SECRET_KEY_PREFIX);
    } catch {
      // ignore
    }
  }
}

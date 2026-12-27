import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import {
  safeParseWebviewMessage,
  ExtensionToWebviewMessage,
  buildStagePrompt,
  STAGE_METADATA,
  createInitialStages,
  sanitizeStageContent,
  AIDLCState,
  StageId,
  StageData,
  STAGE_IDS,
  AISettings,
} from "@aidlc/shared";
import { StorageService } from "../services/storage";
import { AIService } from "../services/ai/aiService";
import { DocService } from "../services/docService";
import { VersionService } from "../services/versionService";
import { getGenerationConfig, generateWithContinuation } from "../services/generation/continuation";
import { generateArchitectureDocument } from "../services/generation/architectureGenerator";
import { log } from "../logger";

/**
 * Manages the AIDLC Webview Panel with AI generation, document export, and persistence.
 */
export class AIDLCPanel {
  /** Folder (relative to the extension root) that contains the bundled React webview. */
  private static readonly WEBVIEW_DIST_DIR = "webview-dist";
  public static currentPanel: AIDLCPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private readonly _storageService: StorageService;
  private _disposables: vscode.Disposable[] = [];

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    storageService: StorageService
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._storageService = storageService;

    // Set webview initial html
    this._update();

    // Hydrate state to webview
    this._hydrateState();

    // Listen for panel disposal
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    // Handle incoming messages from the webview
    this._panel.webview.onDidReceiveMessage(
      (message: unknown) => {
        this._handleMessage(message);
      },
      null,
      this._disposables
    );
  }

  public static render(extensionUri: vscode.Uri, storageService: StorageService): AIDLCPanel {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (AIDLCPanel.currentPanel) {
      AIDLCPanel.currentPanel._panel.reveal(column);
      return AIDLCPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      "aidlcCompanion",
      "AIDLC Companion",
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, AIDLCPanel.WEBVIEW_DIST_DIR)],
      }
    );

    AIDLCPanel.currentPanel = new AIDLCPanel(panel, extensionUri, storageService);
    return AIDLCPanel.currentPanel;
  }

  public postMessage(message: ExtensionToWebviewMessage): Thenable<boolean> {
    return this._panel.webview.postMessage(message);
  }

  private async _hydrateState(): Promise<void> {
    try {
      const state = await this._storageService.getStateForWebview();
      const manifest = await VersionService.loadOrInitManifest(state.stages);

      const payloadState: Record<string, unknown> = {
        ...(state as unknown as Record<string, unknown>),
      };

      if (manifest) {
        payloadState.activeVersionId = manifest.activeVersionId;
        payloadState.versions = manifest.versions;
      }

      await this.postMessage({
        type: "INIT_STATE",
        payload: { state: payloadState },
      });
      log.info("[AIDLC Extension] State hydrated to webview.");
    } catch (err) {
      log.error("[AIDLC Extension] Failed to hydrate state:", err);
    }
  }

  private async _postVersionsUpdate(
    activeVersionId: string,
    versions: unknown[]
  ): Promise<void> {
    await this.postMessage({
      type: "VERSIONS_UPDATED",
      payload: {
        activeVersionId,
        versions: versions as Record<string, unknown>[],
      },
    });
  }

  private async _handleMessage(rawMessage: unknown): Promise<void> {
    const parseResult = safeParseWebviewMessage(rawMessage);

    if (!parseResult.success) {
      const msgType =
        rawMessage && typeof rawMessage === "object" && "type" in rawMessage
          ? String((rawMessage as Record<string, unknown>).type)
          : "unknown";
      log.warn(
        `[AIDLC Extension] Invalid message of type "${msgType}" received from webview:`,
        parseResult.error.format()
      );
      return;
    }

    const message = parseResult.data;
    log.debug(`[AIDLC Extension] Received message: ${message.type}`);

    switch (message.type) {
      case "OPEN_EXTERNAL_REQUEST": {
        // Only allow HTTPS links to be opened from the webview.
        const target = vscode.Uri.parse(message.payload.url, true);
        if (target.scheme !== "https") {
          log.warn(`Blocked non-HTTPS external URL request: ${target.scheme}://...`);
          break;
        }
        await vscode.env.openExternal(target);
        break;
      }

      case "REQUEST_INIT_STATE": {
        await this._hydrateState();
        break;
      }

      case "SAVE_STATE": {
        try {
          await this._storageService.saveState(message.payload.state);
        } catch (err) {
          log.error("[AIDLC Extension] Error saving state:", err);
        }
        break;
      }

      case "GENERATE_STAGE_REQUEST": {
        const { stageId, extraInstructions } = message.payload;
        await this._handleGenerateStage(stageId, extraInstructions);
        break;
      }

      case "SAVE_DOC_REQUEST": {
        const { stageId, content } = message.payload;
        const rawState = await this._storageService.getState();
        const stages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
        const manifest = await VersionService.loadOrInitManifest(stages);
        const activeFolder = manifest ? VersionService.getActiveVersion(manifest).folder : undefined;
        const result = await DocService.saveStageDoc(stageId, content, activeFolder);

        if (result.success && manifest) {
          stages[stageId] = { ...stages[stageId], content };
          const updatedManifest = await VersionService.touchVersionMetadata(manifest, stages);
          await this._postVersionsUpdate(updatedManifest.activeVersionId, updatedManifest.versions);
        }

        await this.postMessage({
          type: "SAVE_DOC_RESPONSE",
          payload: {
            stageId,
            filePath: result.filePath,
            success: result.success,
            error: result.error,
          },
        });

        if (result.success) {
          const location = activeFolder ? `docs/aidlc/${activeFolder}/` : "docs/aidlc/";
          vscode.window.showInformationMessage(
            `AIDLC: Saved ${path.basename(result.filePath)} to ${location}`
          );
        } else {
          vscode.window.showErrorMessage(`AIDLC Save Error: ${result.error}`);
        }
        break;
      }

      case "UPDATE_STAGE_STATE": {
        const { stageId, updates } = message.payload;
        const rawState = await this._storageService.getState();
        const stages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
        if (stages[stageId]) {
          stages[stageId] = {
            ...stages[stageId],
            ...updates,
            lastModified: Date.now(),
          };
          await this._storageService.saveState({ ...rawState, stages, lastSaved: Date.now() });
        }
        break;
      }

      case "CREATE_NEW_VERSION_REQUEST": {
        await this._handleCreateNewVersion(message.payload?.title);
        break;
      }

      case "SWITCH_VERSION_REQUEST": {
        await this._handleSwitchVersion(message.payload.versionId);
        break;
      }

      case "SAVE_VERSION_SNAPSHOT_REQUEST": {
        await this._handleSaveVersionSnapshot();
        break;
      }

      case "RESET_WORKFLOW_REQUEST": {
        // Non-destructive: preserve current idea in its version folder and start a new version.
        await this._handleCreateNewVersion();
        break;
      }

      case "UPDATE_SETTINGS_REQUEST": {
        await this._storageService.updateSettings(message.payload.settings);
        const webviewSettings = await this._storageService.getSettingsForWebview();
        await this.postMessage({
          type: "UPDATE_SETTINGS_RESPONSE",
          payload: { settings: webviewSettings },
        });
        vscode.window.showInformationMessage("AIDLC: AI Provider settings updated.");
        break;
      }

      case "TEST_CONNECTION_REQUEST": {
        const reqSettings = message.payload.settings;
        const startTime = Date.now();
        log.info(`[AIDLC Extension] Testing connection for provider: ${reqSettings.provider}...`);

        try {
          // Resolve key on Extension Host: user-entered key, or fallback to SecretStorage for this provider
          let effectiveKey = reqSettings.apiKey?.trim();
          if (!effectiveKey) {
            effectiveKey = await this._storageService.getApiKey(
              reqSettings.provider,
              reqSettings.baseUrl
            );
          }

          if (
            !effectiveKey &&
            reqSettings.provider !== "vscode-lm" &&
            reqSettings.provider !== "ollama"
          ) {
            throw new Error(
              `No API key configured for ${reqSettings.provider}. Please enter an API key in Settings.`
            );
          }

          const effectiveSettings: AISettings = {
            ...reqSettings,
            apiKey: effectiveKey,
          };

          const provider = AIService.getProvider(effectiveSettings);

          // 45-second timeout for cloud inference / cold-starts
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    "Connection test timed out after 45 seconds. The cloud inference server (e.g. NVIDIA NIM) may be queueing requests or experiencing high load. Please verify your network and model."
                  )
                ),
              45000
            )
          );

          const testPromise = provider.generateStream(
            "You are an API connection tester.",
            "Reply with 'Connected' in one word.",
            () => {},
            { maxTokens: 32, timeoutMs: 45000 }
          );

          const responseText = await Promise.race([testPromise, timeoutPromise]);
          const latencyMs = Date.now() - startTime;
          const cleanText = (responseText || "").trim() || "OK";

          await this.postMessage({
            type: "TEST_CONNECTION_RESPONSE",
            payload: {
              success: true,
              message: `Successfully connected to ${provider.name}! Model response: "${cleanText}"`,
              latencyMs,
            },
          });
        } catch (err: unknown) {
          const latencyMs = Date.now() - startTime;
          const errorMsg = (err as Error).message || String(err);
          log.warn("[AIDLC Extension] Connection test failed:", errorMsg);
          await this.postMessage({
            type: "TEST_CONNECTION_RESPONSE",
            payload: {
              success: false,
              message: errorMsg,
              latencyMs,
            },
          });
        }
        break;
      }
    }
  }

  private async _handleGenerateStage(
    stageId: StageId,
    extraInstructions?: string
  ): Promise<void> {
    try {
      const rawState = await this._storageService.getState();
      const stages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
      const settings = await this._storageService.getEffectiveSettings();
      const manifest = await VersionService.loadOrInitManifest(stages);
      const activeFolder = manifest ? VersionService.getActiveVersion(manifest).folder : undefined;

      const config = getGenerationConfig();
      const provider = AIService.getProvider(settings, {
        ollamaContextWindow: config.ollamaContextWindow,
      });
      log.info(
        `[AIDLC Extension] Generating stage ${stageId} using ${provider.name} (maxOutputTokens=${config.maxOutputTokens}, maxContinuations=${config.maxContinuations})...`
      );

      const onChunk = (chunk: string) => {
        this.postMessage({ type: "GENERATE_STAGE_CHUNK", payload: { stageId, chunk } });
      };
      const onSync = (content: string) => {
        this.postMessage({ type: "GENERATE_STAGE_SYNC", payload: { stageId, content } });
      };
      const onProgress = (message: string, step?: number, totalSteps?: number) => {
        this.postMessage({
          type: "GENERATE_STAGE_PROGRESS",
          payload: { stageId, message, step, totalSteps },
        });
      };

      let fullContent = "";
      const warnings: string[] = [];

      if (stageId === "architecture") {
        // Contract-First + section-by-section generation: locks in names/stack/APIs via a compact
        // canonical contract, gives every section its own full token budget, auto-continues on
        // truncation, and saves incrementally after every section.
        const onCheckpoint = async (contentSoFar: string) => {
          stages[stageId] = {
            ...stages[stageId],
            content: contentSoFar,
            status: "in_progress",
            lastModified: Date.now(),
          };
          await this._storageService.saveState({ ...rawState, stages, lastSaved: Date.now() });
          await DocService.saveStageDoc(stageId, contentSoFar, activeFolder);
        };

        const result = await generateArchitectureDocument(
          provider,
          stages,
          extraInstructions,
          config,
          { onChunk, onSync, onProgress, onCheckpoint }
        );
        fullContent = result.content;
        warnings.push(...result.warnings);
        if (result.contract && activeFolder) {
          await DocService.saveContract(result.contract, activeFolder);
        }
      } else {
        // Single-pass generation with accumulated context and automatic continuation.
        const prompt = buildStagePrompt(stageId, stages, extraInstructions);
        onProgress(`Generating ${STAGE_METADATA[stageId].title}…`);
        const result = await generateWithContinuation(provider, prompt, onChunk, config, (msg) =>
          onProgress(`${STAGE_METADATA[stageId].title}: ${msg}`)
        );
        // Post-sanitize full content to strip any uncaptured thinking tags,
        // prompt echoes, or leading conversational banter before the target heading.
        fullContent = sanitizeStageContent(result.text, stageId);
        if (result.truncated) {
          warnings.push(
            `The ${STAGE_METADATA[stageId].title} document may be incomplete: the output limit was still reached after ${result.continuations} continuation(s). Consider raising "aidlc.generation.maxOutputTokens".`
          );
        }
      }

      if (!fullContent.trim()) {
        throw new Error(
          "The AI provider returned an empty response. If you are using a reasoning model, try increasing \"aidlc.generation.maxOutputTokens\"."
        );
      }

      if (warnings.length > 0) {
        for (const w of warnings) log.warn(`[AIDLC Extension] ${w}`);
        vscode.window
          .showWarningMessage(
            `AIDLC: ${STAGE_METADATA[stageId].title} finished with ${warnings.length} warning(s). ${warnings[0]}`,
            "Show Log"
          )
          .then((choice) => {
            if (choice === "Show Log") log.show();
          });
      }
      // Update state in storage
      stages[stageId] = {
        ...stages[stageId],
        content: fullContent,
        status: "in_progress",
        lastModified: Date.now(),
      };

      // Also reset any downstream stages in storage so that stale deliverables
      // from previous ideas/sessions never linger in subsequent tabs.
      const currentIndex = STAGE_IDS.indexOf(stageId);
      const downstreamIds = STAGE_IDS.slice(currentIndex + 1);
      for (const downId of downstreamIds) {
        stages[downId] = {
          ...stages[downId],
          content: "",
          status: "not_started",
          lastModified: Date.now(),
        };
      }

      await this._storageService.saveState({ ...rawState, stages, lastSaved: Date.now() });

      // Signal completion to webview
      await this.postMessage({
        type: "GENERATE_STAGE_COMPLETE",
        payload: { stageId, fullContent },
      });

      // Also auto-save markdown to the active version folder and update manifest metadata
      await DocService.saveStageDoc(stageId, fullContent, activeFolder);
      if (manifest) {
        const updatedManifest = await VersionService.touchVersionMetadata(
          manifest,
          stages,
          settings.provider,
          settings.model
        );
        await this._postVersionsUpdate(updatedManifest.activeVersionId, updatedManifest.versions);
      }
    } catch (err: unknown) {
      const errorMsg = (err as Error).message || String(err);
      log.error(`[AIDLC Extension] Generation failed for ${stageId}:`, err);
      await this.postMessage({
        type: "GENERATE_STAGE_ERROR",
        payload: { stageId, error: errorMsg },
      });
      vscode.window.showErrorMessage(`AIDLC Generation Error: ${errorMsg}`);
    }
  }

  private async _handleCreateNewVersion(title?: string): Promise<void> {
    let ideaTitle = title?.trim();
    if (!ideaTitle) {
      const entered = await vscode.window.showInputBox({
        title: "AIDLC: New Idea",
        prompt: "Enter a short name for this idea (used as its folder name under docs/aidlc/)",
        placeHolder: "e.g. Expense Splitter",
        ignoreFocusOut: true,
      });
      if (entered === undefined) {
        return; // user cancelled
      }
      ideaTitle = entered.trim() || undefined;
    }

    const rawState = await this._storageService.getState();
    const currentStages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
    const manifest = await VersionService.loadOrInitManifest(currentStages);

    let nextActiveVersionId: string | undefined;
    let nextVersions: unknown[] | undefined;

    if (manifest) {
      // Flush current active idea to disk before starting the new idea folder.
      const currentActive = VersionService.getActiveVersion(manifest);
      await VersionService.flushStagesToVersion(currentStages, currentActive.folder);
      const flushedManifest = await VersionService.touchVersionMetadata(manifest, currentStages);
      const { manifest: createdManifest, entry } = await VersionService.createNewVersion(
        flushedManifest,
        ideaTitle
      );
      nextActiveVersionId = createdManifest.activeVersionId;
      nextVersions = createdManifest.versions;
      log.info(`[AIDLC Extension] Created new idea folder "${entry.folder}" ("${entry.title}").`);
    }

    const initialStages = createInitialStages();
    const settings = await this._storageService.getSettingsForWebview();
    const newState: AIDLCState = {
      activeStageId: "idea",
      stages: initialStages,
      settings,
      lastSaved: Date.now(),
    };
    await this._storageService.saveState(newState as unknown as Record<string, unknown>);

    const payloadState: Record<string, unknown> = {
      ...(newState as unknown as Record<string, unknown>),
    };
    if (nextActiveVersionId && nextVersions) {
      payloadState.activeVersionId = nextActiveVersionId;
      payloadState.versions = nextVersions;
    }

    await this.postMessage({
      type: "INIT_STATE",
      payload: { state: payloadState },
    });

    const msg = nextActiveVersionId
      ? `AIDLC: Started new idea at docs/aidlc/${nextActiveVersionId}/. Previous ideas remain preserved.`
      : "AIDLC: Started a new idea!";
    vscode.window.showInformationMessage(msg);
  }

  private async _handleSaveVersionSnapshot(): Promise<void> {
    const rawState = await this._storageService.getState();
    const currentStages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
    const manifest = await VersionService.loadOrInitManifest(currentStages);
    if (!manifest) {
      vscode.window.showWarningMessage(
        "AIDLC: Open a workspace folder to save revision snapshots under history/."
      );
      return;
    }

    const settings = await this._storageService.getSettingsForWebview();
    const { manifest: updatedManifest, snapshot } = await VersionService.saveVersionSnapshot(
      manifest,
      currentStages,
      settings.provider,
      settings.model
    );

    await this._postVersionsUpdate(updatedManifest.activeVersionId, updatedManifest.versions);
    vscode.window.showInformationMessage(
      `AIDLC: Saved revision ${snapshot.id} to docs/aidlc/${snapshot.folder}/`
    );
  }

  private async _handleSwitchVersion(versionId: string): Promise<void> {
    const rawState = await this._storageService.getState();
    const currentStages = (rawState.stages as Record<StageId, StageData>) || createInitialStages();
    const manifest = await VersionService.loadOrInitManifest(currentStages);
    if (!manifest) {
      vscode.window.showWarningMessage(
        "AIDLC: Open a workspace folder to switch between saved idea versions."
      );
      return;
    }

    const target = manifest.versions.find((v) => v.id === versionId);
    if (!target) {
      vscode.window.showErrorMessage(`AIDLC: Version "${versionId}" not found.`);
      return;
    }

    // Flush current active idea to disk before switching.
    const currentActive = VersionService.getActiveVersion(manifest);
    if (currentActive.id !== target.id) {
      await VersionService.flushStagesToVersion(currentStages, currentActive.folder);
      await VersionService.touchVersionMetadata(manifest, currentStages);
    }

    const targetStages = await VersionService.loadStagesFromVersion(target.folder);
    const updatedManifest = {
      ...manifest,
      activeVersionId: target.id,
    };
    await VersionService.saveManifest(updatedManifest);

    const settings = await this._storageService.getSettingsForWebview();
    const nextState: AIDLCState = {
      activeStageId: "idea",
      stages: targetStages,
      settings,
      lastSaved: Date.now(),
    };
    await this._storageService.saveState(nextState as unknown as Record<string, unknown>);

    await this.postMessage({
      type: "INIT_STATE",
      payload: {
        state: {
          ...(nextState as unknown as Record<string, unknown>),
          activeVersionId: updatedManifest.activeVersionId,
          versions: updatedManifest.versions,
        },
      },
    });

    log.info(`[AIDLC Extension] Switched to version ${target.id} ("${target.title}").`);
  }

  private _update(): void {
    const webview = this._panel.webview;
    this._panel.title = "AIDLC Companion";
    this._panel.webview.html = this._getHtmlForWebview(webview);
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const webviewDistUri = vscode.Uri.joinPath(this._extensionUri, AIDLCPanel.WEBVIEW_DIST_DIR);
    const scriptPathOnDisk = path.join(webviewDistUri.fsPath, "assets", "index.js");
    const stylePathOnDisk = path.join(webviewDistUri.fsPath, "assets", "index.css");

    const scriptExists = fs.existsSync(scriptPathOnDisk);
    const styleExists = fs.existsSync(stylePathOnDisk);

    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(webviewDistUri, "assets", "index.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(webviewDistUri, "assets", "index.css")
    );

    const nonce = getNonce();

    if (!scriptExists) {
      return `<!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>AIDLC Companion</title>
        <style>
          body { font-family: sans-serif; padding: 2rem; color: var(--vscode-foreground); }
          .card { background: var(--vscode-editor-background); border: 1px solid var(--vscode-panel-border); padding: 1.5rem; border-radius: 4px; }
          code { background: var(--vscode-textCodeBlock-background); padding: 2px 6px; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>AIDLC Companion - Webview Build Required</h2>
          <p>The React webview bundle was not found at <code>packages/extension/webview-dist/assets/index.js</code>.</p>
          <p>Please compile the webview package by running:</p>
          <pre><code>npm run build --workspace=@aidlc/webview</code></pre>
        </div>
      </body>
      </html>`;
    }

    return `<!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-src 'none'; style-src ${
        webview.cspSource
      } 'unsafe-inline'; script-src 'nonce-${nonce}' ${webview.cspSource}; font-src ${webview.cspSource}; img-src ${webview.cspSource} data:;">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      ${styleExists ? `<link rel="stylesheet" type="text/css" href="${styleUri}">` : ""}
      <title>AIDLC Companion</title>
    </head>
    <body>
      <div id="root"></div>
      <script type="module" nonce="${nonce}" src="${scriptUri}"></script>
    </body>
    </html>`;
  }

  public dispose(): void {
    AIDLCPanel.currentPanel = undefined;
    this._panel.dispose();

    while (this._disposables.length) {
      const disposable = this._disposables.pop();
      if (disposable) {
        disposable.dispose();
      }
    }
  }
}

function getNonce(): string {
  return crypto.randomBytes(16).toString("base64");
}

import * as vscode from "vscode";
import { StageId, STAGE_METADATA, ArchitectureContract } from "@aidlc/shared";
import { log } from "../logger";

export class DocService {
  private static readonly CONTRACT_FILENAME = "contract.json";

  /** Returns the root `docs/aidlc` Uri in the primary workspace, if one is open. */
  public static getDocsRootUri(): vscode.Uri | undefined {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return undefined;
    }
    return vscode.Uri.joinPath(folders[0].uri, "docs", "aidlc");
  }

  /** Returns the Uri to a version directory (`docs/aidlc/<folder>`), supporting nested paths like `idea/history/v1`. */
  public static getVersionDirUri(versionFolder: string): vscode.Uri | undefined {
    const root = DocService.getDocsRootUri();
    if (!root) return undefined;
    const segments = versionFolder.split(/[\\/]+/).filter(Boolean);
    return vscode.Uri.joinPath(root, ...segments);
  }

  /**
   * Returns the Uri to the stage markdown file in the primary workspace.
   * When `versionFolder` is provided, scopes to `docs/aidlc/<versionFolder>/<filename>`.
   */
  public static getStageDocUri(
    stageId: StageId,
    versionFolder?: string
  ): vscode.Uri | undefined {
    const root = DocService.getDocsRootUri();
    if (!root) return undefined;

    const filename = STAGE_METADATA[stageId]?.filename || `${stageId}.md`;
    if (!versionFolder) {
      return vscode.Uri.joinPath(root, filename);
    }
    const segments = versionFolder.split(/[\\/]+/).filter(Boolean);
    return vscode.Uri.joinPath(root, ...segments, filename);
  }

  /** Returns the display path to the stage markdown file. */
  public static getStageDocPath(stageId: StageId, versionFolder?: string): string | undefined {
    return DocService.getStageDocUri(stageId, versionFolder)?.fsPath;
  }

  /**
   * Persists the stage markdown content into `docs/aidlc/<versionFolder>/<filename>.md`.
   * Uses vscode.workspace.fs for compatibility with remote workspaces and virtual filesystems.
   */
  public static async saveStageDoc(
    stageId: StageId,
    content: string,
    versionFolder?: string
  ): Promise<{ filePath: string; success: boolean; error?: string }> {
    const targetUri = DocService.getStageDocUri(stageId, versionFolder);

    if (!targetUri) {
      return {
        filePath: "",
        success: false,
        error: "No active workspace folder found. Open a workspace folder first to save markdown documents.",
      };
    }

    try {
      const dirUri = vscode.Uri.joinPath(targetUri, "..");
      await vscode.workspace.fs.createDirectory(dirUri);

      const encoder = new TextEncoder();
      await vscode.workspace.fs.writeFile(targetUri, encoder.encode(content));

      return {
        filePath: targetUri.fsPath,
        success: true,
      };
    } catch (err: unknown) {
      const message = (err as Error).message || String(err);
      return {
        filePath: targetUri.fsPath,
        success: false,
        error: message,
      };
    }
  }

  /** Reads a stage markdown file if it exists, otherwise returns undefined. */
  public static async readStageDoc(
    stageId: StageId,
    versionFolder?: string
  ): Promise<string | undefined> {
    const uri = DocService.getStageDocUri(stageId, versionFolder);
    if (!uri) return undefined;

    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      return new TextDecoder().decode(bytes);
    } catch {
      return undefined;
    }
  }

  /** Saves the canonical Architecture Contract JSON inside the version folder. */
  public static async saveContract(
    contract: ArchitectureContract,
    versionFolder: string
  ): Promise<void> {
    const dirUri = DocService.getVersionDirUri(versionFolder);
    if (!dirUri) return;

    try {
      await vscode.workspace.fs.createDirectory(dirUri);
      const targetUri = vscode.Uri.joinPath(dirUri, DocService.CONTRACT_FILENAME);
      await vscode.workspace.fs.writeFile(
        targetUri,
        new TextEncoder().encode(JSON.stringify(contract, null, 2))
      );
    } catch (err) {
      log.warn("[DocService] Failed to save architecture contract:", err);
    }
  }

  /** Reads the canonical Architecture Contract JSON from the version folder if present. */
  public static async readContract(
    versionFolder: string
  ): Promise<ArchitectureContract | undefined> {
    const dirUri = DocService.getVersionDirUri(versionFolder);
    if (!dirUri) return undefined;

    try {
      const targetUri = vscode.Uri.joinPath(dirUri, DocService.CONTRACT_FILENAME);
      const bytes = await vscode.workspace.fs.readFile(targetUri);
      return JSON.parse(new TextDecoder().decode(bytes)) as ArchitectureContract;
    } catch {
      return undefined;
    }
  }

  /** Opens the stage markdown document in the VS Code editor. */
  public static async openStageDoc(stageId: StageId, versionFolder?: string): Promise<void> {
    const uri = DocService.getStageDocUri(stageId, versionFolder);
    if (!uri) return;

    try {
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, {
        preview: false,
        viewColumn: vscode.ViewColumn.Beside,
      });
    } catch (err) {
      log.error("[DocService] Failed to open document:", err);
    }
  }
}

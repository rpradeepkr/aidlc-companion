import * as vscode from "vscode";
import {
  DEFAULT_VERSION_TITLE,
  STAGE_IDS,
  StageData,
  StageId,
  VersionEntry,
  VersionSnapshot,
  VersionsManifest,
  VersionsManifestSchema,
  countCompletedStages,
  createInitialStages,
  createNextSnapshotEntry,
  createNextVersionEntry,
  deriveVersionTitle,
} from "@aidlc/shared";
import { DocService } from "./docService";
import { log } from "../logger";

/**
 * Manages Idea folders (`docs/aidlc/<idea-slug>/`) with flat active markdown files
 * and explicit archived revision snapshots (`docs/aidlc/<idea-slug>/history/vN/`).
 * Falls back cleanly when no workspace folder is open.
 */
export class VersionService {
  private static readonly MANIFEST_FILENAME = "manifest.json";

  private static _getManifestUri(): vscode.Uri | undefined {
    const root = DocService.getDocsRootUri();
    if (!root) return undefined;
    return vscode.Uri.joinPath(root, VersionService.MANIFEST_FILENAME);
  }

  /**
   * Loads `docs/aidlc/manifest.json`.
   * - If missing and legacy flat `docs/aidlc/*.md` files exist, copies them non-destructively into
   *   a readable idea folder derived from `01-idea.md` (or `initial-idea/`).
   * - If missing and no legacy files exist, creates an initial idea entry.
   * - Returns `undefined` when no workspace folder is open.
   */
  public static async loadOrInitManifest(
    fallbackStages?: Record<StageId, StageData>
  ): Promise<VersionsManifest | undefined> {
    const manifestUri = VersionService._getManifestUri();
    if (!manifestUri) return undefined;

    try {
      const bytes = await vscode.workspace.fs.readFile(manifestUri);
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      const validated = VersionsManifestSchema.safeParse(parsed);
      if (validated.success) {
        const exists = validated.data.versions.some((v) => v.id === validated.data.activeVersionId);
        if (!exists) {
          validated.data.activeVersionId =
            validated.data.versions[validated.data.versions.length - 1].id;
        }
        return validated.data;
      }
      log.warn("[VersionService] manifest.json schema mismatch; recreating index.");
    } catch {
      // File does not exist yet — migrate legacy flat docs or initialize fresh idea.
    }

    // Peek at legacy flat idea doc to choose a readable folder name before migrating.
    const legacyIdea = await DocService.readStageDoc("idea");
    const hasLegacyIdea = !!(legacyIdea && legacyIdea.trim().length > 0);
    const initialTitle = hasLegacyIdea
      ? deriveVersionTitle(legacyIdea!, "Initial Idea")
      : fallbackStages?.idea?.content?.trim()
        ? deriveVersionTitle(fallbackStages.idea.content, DEFAULT_VERSION_TITLE)
        : DEFAULT_VERSION_TITLE;

    const firstIdea = createNextVersionEntry([], { title: initialTitle });
    let migratedCount = 0;

    // Non-destructively copy any legacy flat markdown files into the readable idea folder.
    for (const stageId of STAGE_IDS) {
      const legacyContent = await DocService.readStageDoc(stageId);
      if (legacyContent && legacyContent.trim().length > 0) {
        await DocService.saveStageDoc(stageId, legacyContent, firstIdea.folder);
        migratedCount++;
      }
    }

    if (migratedCount > 0) {
      firstIdea.completedStages = migratedCount;
      log.info(
        `[VersionService] Migrated ${migratedCount} legacy doc(s) into docs/aidlc/${firstIdea.folder}/.`
      );
    } else if (fallbackStages) {
      const completed = countCompletedStages(fallbackStages);
      if (completed > 0) {
        firstIdea.completedStages = completed;
      }
    }

    const manifest: VersionsManifest = {
      schemaVersion: 1,
      activeVersionId: firstIdea.id,
      versions: [firstIdea],
    };

    await VersionService.saveManifest(manifest);
    return manifest;
  }

  public static async saveManifest(manifest: VersionsManifest): Promise<void> {
    const manifestUri = VersionService._getManifestUri();
    const rootUri = DocService.getDocsRootUri();
    if (!manifestUri || !rootUri) return;

    try {
      await vscode.workspace.fs.createDirectory(rootUri);
      await vscode.workspace.fs.writeFile(
        manifestUri,
        new TextEncoder().encode(JSON.stringify(manifest, null, 2))
      );
    } catch (err) {
      log.warn("[VersionService] Failed to write manifest.json:", err);
    }
  }

  /** Returns the active Idea entry from the manifest. */
  public static getActiveVersion(manifest: VersionsManifest): VersionEntry {
    return (
      manifest.versions.find((v) => v.id === manifest.activeVersionId) ||
      manifest.versions[manifest.versions.length - 1]
    );
  }

  /** Flushes all non-empty stage markdown files into the specified folder. */
  public static async flushStagesToVersion(
    stages: Record<StageId, StageData>,
    folder: string
  ): Promise<void> {
    for (const stageId of STAGE_IDS) {
      const content = stages[stageId]?.content || "";
      if (content.trim().length > 0) {
        await DocService.saveStageDoc(stageId, content, folder);
      }
    }
  }

  /** Loads all stage markdown files from a folder into a fresh StageData map. */
  public static async loadStagesFromVersion(
    folder: string
  ): Promise<Record<StageId, StageData>> {
    const stages = createInitialStages();
    for (const stageId of STAGE_IDS) {
      const content = await DocService.readStageDoc(stageId, folder);
      if (content !== undefined) {
        stages[stageId] = {
          ...stages[stageId],
          content,
          status: content.trim().length > 0 ? "in_progress" : "not_started",
          lastModified: Date.now(),
        };
      }
    }
    return stages;
  }

  /** Updates metadata for the active idea (title, timestamps, provider/model, completed count). */
  public static async touchVersionMetadata(
    manifest: VersionsManifest,
    stages: Record<StageId, StageData>,
    provider?: string,
    model?: string
  ): Promise<VersionsManifest> {
    const active = VersionService.getActiveVersion(manifest);
    const ideaContent = stages.idea?.content || "";
    const derivedTitle =
      active.title === DEFAULT_VERSION_TITLE && ideaContent.trim().length > 0
        ? deriveVersionTitle(ideaContent, active.title)
        : active.title;

    const updated: VersionEntry = {
      ...active,
      title: derivedTitle,
      updatedAt: Date.now(),
      completedStages: countCompletedStages(stages),
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
    };

    const nextManifest: VersionsManifest = {
      ...manifest,
      versions: manifest.versions.map((v) => (v.id === active.id ? updated : v)),
    };

    await VersionService.saveManifest(nextManifest);
    return nextManifest;
  }

  /** Creates a new readable idea folder (`docs/aidlc/<slug>/`) and switches `activeVersionId` to it. */
  public static async createNewVersion(
    manifest: VersionsManifest,
    title?: string
  ): Promise<{ manifest: VersionsManifest; entry: VersionEntry }> {
    const entry = createNextVersionEntry(manifest.versions, { title });
    const dirUri = DocService.getVersionDirUri(entry.folder);
    if (dirUri) {
      try {
        await vscode.workspace.fs.createDirectory(dirUri);
      } catch (err) {
        log.warn(`[VersionService] Failed to create directory ${entry.folder}:`, err);
      }
    }

    const nextManifest: VersionsManifest = {
      ...manifest,
      activeVersionId: entry.id,
      versions: [...manifest.versions, entry],
    };
    await VersionService.saveManifest(nextManifest);
    return { manifest: nextManifest, entry };
  }

  /**
   * Creates an archived revision snapshot (`docs/aidlc/<idea-folder>/history/vN/`)
   * containing all current non-empty stage markdown files and `contract.json` (if present).
   */
  public static async saveVersionSnapshot(
    manifest: VersionsManifest,
    stages: Record<StageId, StageData>,
    provider?: string,
    model?: string
  ): Promise<{ manifest: VersionsManifest; snapshot: VersionSnapshot }> {
    const active = VersionService.getActiveVersion(manifest);
    const completedStages = countCompletedStages(stages);
    const snapshot = createNextSnapshotEntry(active, {
      completedStages,
      provider: provider || active.provider,
      model: model || active.model,
    });

    // Save current active markdown files first, then copy into history/vN/.
    await VersionService.flushStagesToVersion(stages, active.folder);
    await VersionService.flushStagesToVersion(stages, snapshot.folder);

    const contract = await DocService.readContract(active.folder);
    if (contract) {
      await DocService.saveContract(contract, snapshot.folder);
    }

    const updatedIdea: VersionEntry = {
      ...active,
      updatedAt: Date.now(),
      completedStages,
      snapshots: [...(active.snapshots || []), snapshot],
    };

    const nextManifest: VersionsManifest = {
      ...manifest,
      versions: manifest.versions.map((v) => (v.id === active.id ? updatedIdea : v)),
    };
    await VersionService.saveManifest(nextManifest);

    log.info(`[VersionService] Saved snapshot ${snapshot.id} to docs/aidlc/${snapshot.folder}/.`);
    return { manifest: nextManifest, snapshot };
  }
}

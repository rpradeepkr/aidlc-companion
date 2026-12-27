import { z } from "zod";
import { StageData, StageId, STAGE_IDS } from "./types";

/**
 * An archived revision snapshot inside `<idea-folder>/history/vN/`.
 * Only created when the user explicitly clicks "+ New Version".
 */
export const VersionSnapshotSchema = z.object({
  id: z.string().min(1),
  versionNumber: z.number().int().positive(),
  folder: z.string().min(1),
  createdAt: z.number(),
  completedStages: z.number().int().min(0).max(STAGE_IDS.length).optional(),
  provider: z.string().optional(),
  model: z.string().optional(),
});
export type VersionSnapshot = z.infer<typeof VersionSnapshotSchema>;

/**
 * Represents one Idea folder directly under `docs/aidlc/<folder>/`.
 * Active markdown docs live flat inside `<folder>/`; archived revisions live in `<folder>/history/vN/`.
 */
export const VersionEntrySchema = z.object({
  id: z.string().min(1),
  versionNumber: z.number().int().positive(),
  folder: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  provider: z.string().optional(),
  model: z.string().optional(),
  completedStages: z.number().int().min(0).max(STAGE_IDS.length).optional(),
  snapshots: z.array(VersionSnapshotSchema).default([]),
});
export type VersionEntry = z.infer<typeof VersionEntrySchema>;

export const VersionsManifestSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  activeVersionId: z.string().min(1),
  versions: z.array(VersionEntrySchema).min(1),
});
export type VersionsManifest = z.infer<typeof VersionsManifestSchema>;

export const DEFAULT_VERSION_TITLE = "New Idea";
export const DEFAULT_IDEA_SLUG = "new-idea";

/** Converts a human-readable idea title into a safe lowercase kebab-case folder name. */
export function slugifyIdeaTitle(title: string, fallback = DEFAULT_IDEA_SLUG): string {
  const slug = (title || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || fallback;
}

/** Ensures a folder slug is unique among existing idea folders by appending `-2`, `-3`, etc. */
export function makeUniqueFolderSlug(baseSlug: string, existingFolders: string[]): string {
  const taken = new Set(existingFolders.map((f) => f.toLowerCase()));
  if (!taken.has(baseSlug.toLowerCase())) {
    return baseSlug;
  }
  let suffix = 2;
  while (taken.has(`${baseSlug}-${suffix}`.toLowerCase())) {
    suffix++;
  }
  return `${baseSlug}-${suffix}`;
}

/**
 * Builds the next Idea entry (`docs/aidlc/<slug>/`).
 * Folder names are derived from the idea title so they are immediately readable on disk.
 */
export function createNextVersionEntry(
  existingVersions: VersionEntry[],
  options?: { title?: string; now?: number }
): VersionEntry {
  const maxNum = existingVersions.reduce((max, v) => Math.max(max, v.versionNumber), 0);
  const versionNumber = maxNum + 1;
  const title = (options?.title || "").trim() || DEFAULT_VERSION_TITLE;
  const baseSlug = slugifyIdeaTitle(title, `${DEFAULT_IDEA_SLUG}-${versionNumber}`);
  const folder = makeUniqueFolderSlug(
    baseSlug,
    existingVersions.map((v) => v.folder)
  );
  const now = options?.now ?? Date.now();
  return {
    id: folder,
    versionNumber,
    folder,
    title,
    createdAt: now,
    updatedAt: now,
    completedStages: 0,
    snapshots: [],
  };
}

/**
 * Builds the next revision snapshot (`<idea-folder>/history/v1/`, `v2/`, ...) for an existing idea.
 */
export function createNextSnapshotEntry(
  idea: VersionEntry,
  options?: { now?: number; completedStages?: number; provider?: string; model?: string }
): VersionSnapshot {
  const existing = idea.snapshots || [];
  const maxNum = existing.reduce((max, s) => Math.max(max, s.versionNumber), 0);
  const versionNumber = maxNum + 1;
  const id = `v${versionNumber}`;
  return {
    id,
    versionNumber,
    folder: `${idea.folder}/history/${id}`,
    createdAt: options?.now ?? Date.now(),
    completedStages: options?.completedStages,
    provider: options?.provider,
    model: options?.model,
  };
}

/**
 * Derives a short, human-readable title from the Idea stage markdown.
 * Prefers the first substantive heading or line after the generic boilerplate title.
 */
export function deriveVersionTitle(ideaMarkdown: string, fallback = DEFAULT_VERSION_TITLE): string {
  const text = (ideaMarkdown || "").trim();
  if (!text) return fallback;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const raw of lines) {
    // Skip generic generated document titles like "# Project Vision & Overview"
    if (/^#\s+project vision\s*(&\s*overview)?$/i.test(raw)) continue;
    // Skip pure section labels like "## 1. Executive Summary"
    if (/^#{1,6}\s+\d+\.\s+executive summary$/i.test(raw)) continue;
    // Skip markdown rules / table separators
    if (/^[-*_]{3,}$/.test(raw) || /^\|[\s:-]+\|$/.test(raw)) continue;

    const cleaned = raw
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/\*\*|__|`|\*/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (cleaned.length < 3) continue;
    return cleaned.length > 48 ? `${cleaned.slice(0, 45).trimEnd()}...` : cleaned;
  }

  return fallback;
}

/** Counts how many stages have non-empty markdown content. */
export function countCompletedStages(stages: Record<StageId, StageData>): number {
  let count = 0;
  for (const id of STAGE_IDS) {
    if (stages[id]?.content?.trim().length > 0) {
      count++;
    }
  }
  return count;
}

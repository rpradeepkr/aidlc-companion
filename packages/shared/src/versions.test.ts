import { describe, it, expect } from "vitest";
import {
  DEFAULT_VERSION_TITLE,
  VersionsManifestSchema,
  countCompletedStages,
  createNextSnapshotEntry,
  createNextVersionEntry,
  deriveVersionTitle,
  makeUniqueFolderSlug,
  slugifyIdeaTitle,
} from "./versions";
import { createInitialStages } from "./types";

describe("Version Helpers (Option B: Idea folders + history/vN snapshots)", () => {
  it("slugifies titles and deduplicates collisions", () => {
    expect(slugifyIdeaTitle("Expense Splitter!!")).toBe("expense-splitter");
    expect(slugifyIdeaTitle("   ")).toBe("new-idea");
    expect(makeUniqueFolderSlug("expense-splitter", ["expense-splitter"])).toBe(
      "expense-splitter-2"
    );
    expect(
      makeUniqueFolderSlug("expense-splitter", ["expense-splitter", "expense-splitter-2"])
    ).toBe("expense-splitter-3");
  });

  it("creates readable idea folders and nested history/vN snapshots", () => {
    const idea1 = createNextVersionEntry([], { title: "Expense Splitter", now: 1000 });
    expect(idea1.id).toBe("expense-splitter");
    expect(idea1.folder).toBe("expense-splitter");
    expect(idea1.snapshots).toEqual([]);

    const idea2 = createNextVersionEntry([idea1], { title: "Expense Splitter", now: 2000 });
    expect(idea2.id).toBe("expense-splitter-2");
    expect(idea2.folder).toBe("expense-splitter-2");

    const snap1 = createNextSnapshotEntry(idea1, { now: 3000, completedStages: 4 });
    expect(snap1.id).toBe("v1");
    expect(snap1.folder).toBe("expense-splitter/history/v1");
    expect(snap1.completedStages).toBe(4);

    const idea1WithSnap = { ...idea1, snapshots: [snap1] };
    const snap2 = createNextSnapshotEntry(idea1WithSnap, { now: 4000, completedStages: 6 });
    expect(snap2.id).toBe("v2");
    expect(snap2.folder).toBe("expense-splitter/history/v2");

    const parsed = VersionsManifestSchema.safeParse({
      schemaVersion: 1,
      activeVersionId: idea2.id,
      versions: [{ ...idea1WithSnap, snapshots: [snap1, snap2] }, idea2],
    });
    expect(parsed.success).toBe(true);
  });

  it("parses legacy manifest entries without snapshots field", () => {
    const parsed = VersionsManifestSchema.safeParse({
      schemaVersion: 1,
      activeVersionId: "v1",
      versions: [
        {
          id: "v1",
          versionNumber: 1,
          folder: "v1",
          title: "Legacy Idea",
          createdAt: 1000,
          updatedAt: 1000,
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.versions[0].snapshots).toEqual([]);
    }
  });

  it("derives readable titles while skipping generic boilerplate headings", () => {
    const md = `# Project Vision & Overview
## 1. Executive Summary
**SplitWise Lite**: a mobile-first group expense splitter with instant settlement.`;
    expect(deriveVersionTitle(md)).toBe("SplitWise Lite: a mobile-first group expense...");

    expect(deriveVersionTitle("")).toBe(DEFAULT_VERSION_TITLE);
    expect(deriveVersionTitle("# Project Vision & Overview\n")).toBe(DEFAULT_VERSION_TITLE);
  });

  it("counts completed stages accurately", () => {
    const stages = createInitialStages();
    expect(countCompletedStages(stages)).toBe(0);
    stages.idea.content = "My idea";
    stages.requirements.content = "FR-01";
    stages.architecture.content = "   ";
    expect(countCompletedStages(stages)).toBe(2);
  });
});

import { useState, useEffect, useCallback } from "react";
import { vscode } from "../vscode";
import {
  safeParseExtensionMessage,
  createInitialStages,
  StageId,
  StageData,
  AISettings,
  AIDLCState,
  STAGE_IDS,
  VersionEntry,
} from "@aidlc/shared";

export function useAppState() {
  const [stages, setStages] = useState<Record<StageId, StageData>>(() => createInitialStages());
  const [activeStageId, setActiveStageId] = useState<StageId>("idea");
  const [settings, setSettings] = useState<AISettings>({ provider: "vscode-lm" });
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingStageId, setGeneratingStageId] = useState<StageId | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Handle incoming IPC messages from Extension Host
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const result = safeParseExtensionMessage(event.data);
      if (!result.success) return;

      const message = result.data;

      switch (message.type) {
        case "INIT_STATE": {
          const raw = message.payload.state as Partial<AIDLCState> & {
            versions?: VersionEntry[];
            activeVersionId?: string;
          };
          if (raw.stages) {
            setStages((prev) => ({ ...prev, ...raw.stages }));
          }
          if (raw.activeStageId) {
            setActiveStageId(raw.activeStageId);
          }
          if (raw.settings) {
            setSettings(raw.settings);
          }
          if (Array.isArray(raw.versions)) {
            setVersions(raw.versions);
          }
          if (typeof raw.activeVersionId === "string") {
            setActiveVersionId(raw.activeVersionId);
          }
          setIsHydrated(true);
          break;
        }

        case "VERSIONS_UPDATED": {
          setActiveVersionId(message.payload.activeVersionId);
          setVersions(message.payload.versions as unknown as VersionEntry[]);
          break;
        }

        case "GENERATE_STAGE_CHUNK": {
          const { stageId, chunk } = message.payload;
          setStages((prev) => {
            const current = prev[stageId];
            return {
              ...prev,
              [stageId]: {
                ...current,
                content: (current?.content || "") + chunk,
                status: "in_progress",
              },
            };
          });
          break;
        }

        case "GENERATE_STAGE_PROGRESS": {
          setStatusMessage(message.payload.message);
          break;
        }

        case "GENERATE_STAGE_SYNC": {
          const { stageId, content } = message.payload;
          setStages((prev) => {
            const current = prev[stageId];
            return {
              ...prev,
              [stageId]: {
                ...current,
                content,
                status: "in_progress",
              },
            };
          });
          break;
        }

        case "GENERATE_STAGE_COMPLETE": {
          const { stageId, fullContent } = message.payload;
          setStages((prev) => {
            const current = prev[stageId];
            return {
              ...prev,
              [stageId]: {
                ...current,
                content: fullContent,
                status: "in_progress",
                lastModified: Date.now(),
              },
            };
          });
          setIsGenerating(false);
          setGeneratingStageId(null);
          setStatusMessage(`Generated ${stageId} deliverables!`);
          break;
        }

        case "GENERATE_STAGE_ERROR": {
          setIsGenerating(false);
          setGeneratingStageId(null);
          setStatusMessage(`Generation failed: ${message.payload.error}`);
          break;
        }

        case "SAVE_DOC_RESPONSE": {
          if (message.payload.success) {
            setStatusMessage(`Saved to ${message.payload.filePath}`);
          } else {
            setStatusMessage(`Save error: ${message.payload.error}`);
          }
          break;
        }

        case "UPDATE_SETTINGS_RESPONSE": {
          setSettings(message.payload.settings);
          setStatusMessage("AI Provider settings updated.");
          break;
        }
      }
    };

    window.addEventListener("message", handleMessage);
    vscode.postMessage({ type: "REQUEST_INIT_STATE" });

    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // AI Generation trigger
  const generateStage = useCallback(
    (stageId: StageId, extraInstructions?: string) => {
      setIsGenerating(true);
      setGeneratingStageId(stageId);
      setStatusMessage(`Generating ${stageId} deliverables with ${settings.provider}...`);

      const currentIndex = STAGE_IDS.indexOf(stageId);
      const downstreamIds = STAGE_IDS.slice(currentIndex + 1);

      // Clear current stage to receive fresh stream, AND clear all downstream stages
      // so stale deliverables from previous ideas/sessions never linger in subsequent tabs.
      setStages((prev) => {
        const next = { ...prev };
        next[stageId] = {
          ...next[stageId],
          content: "",
          status: "in_progress",
          lastModified: Date.now(),
        };
        for (const downId of downstreamIds) {
          next[downId] = {
            ...next[downId],
            content: "",
            status: "not_started",
            lastModified: Date.now(),
          };
        }
        return next;
      });

      // Synchronize downstream resets to extension host storage immediately
      for (const downId of downstreamIds) {
        vscode.postMessage({
          type: "UPDATE_STAGE_STATE",
          payload: {
            stageId: downId,
            updates: { content: "", status: "not_started" },
          },
        });
      }

      vscode.postMessage({
        type: "GENERATE_STAGE_REQUEST",
        payload: { stageId, extraInstructions },
      });
    },
    [settings.provider]
  );

  // Markdown Doc Export trigger (docs/aidlc/)
  const saveDoc = useCallback((stageId: StageId, content: string) => {
    vscode.postMessage({
      type: "SAVE_DOC_REQUEST",
      payload: { stageId, content },
    });
  }, []);

  // Manual content updates
  const updateContent = useCallback((stageId: StageId, content: string) => {
    setStages((prev) => {
      const updated = {
        ...prev,
        [stageId]: {
          ...prev[stageId],
          content,
          status: prev[stageId].status === "not_started" ? "in_progress" : prev[stageId].status,
          lastModified: Date.now(),
        },
      };

      vscode.postMessage({
        type: "UPDATE_STAGE_STATE",
        payload: {
          stageId,
          updates: { content, status: updated[stageId].status },
        },
      });

      return updated;
    });
  }, []);

  // Approve & Next Stage
  const approveAndNext = useCallback((stageId: StageId) => {
    setStages((prev) => {
      const updated = {
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: "approved" as const,
          lastModified: Date.now(),
        },
      };

      vscode.postMessage({
        type: "UPDATE_STAGE_STATE",
        payload: {
          stageId,
          updates: { status: "approved" },
        },
      });

      // Auto-save doc
      vscode.postMessage({
        type: "SAVE_DOC_REQUEST",
        payload: { stageId, content: updated[stageId].content },
      });

      // When advancing to the next stage, ensure it starts fresh unless it was newly generated
      const currentIndex = STAGE_IDS.indexOf(stageId);
      if (currentIndex < STAGE_IDS.length - 1) {
        const nextId = STAGE_IDS[currentIndex + 1];
        if (updated[nextId].status !== "in_progress") {
          updated[nextId] = {
            ...updated[nextId],
            content: "",
            status: "not_started",
            lastModified: Date.now(),
          };

          vscode.postMessage({
            type: "UPDATE_STAGE_STATE",
            payload: {
              stageId: nextId,
              updates: { content: "", status: "not_started" },
            },
          });
        }
      }

      return updated;
    });

    // Move to next stage
    const currentIndex = STAGE_IDS.indexOf(stageId);
    if (currentIndex < STAGE_IDS.length - 1) {
      const nextId = STAGE_IDS[currentIndex + 1];
      setActiveStageId(nextId);
    }
  }, []);

  // Clear a specific stage's content and all downstream stages to start fresh
  const clearStage = useCallback((stageId: StageId) => {
    const currentIndex = STAGE_IDS.indexOf(stageId);
    const affectedIds = STAGE_IDS.slice(currentIndex);

    setStages((prev) => {
      const next = { ...prev };
      for (const id of affectedIds) {
        next[id] = {
          ...next[id],
          content: "",
          status: "not_started",
          lastModified: Date.now(),
        };
      }
      return next;
    });

    for (const id of affectedIds) {
      vscode.postMessage({
        type: "UPDATE_STAGE_STATE",
        payload: {
          stageId: id,
          updates: { content: "", status: "not_started" },
        },
      });
    }

    setStatusMessage(`Cleared ${stageId}${affectedIds.length > 1 ? " and downstream tabs" : ""}.`);
  }, []);

  // Create a new idea version (non-destructive; keeps previous versions in docs/aidlc/vN/)
  const createNewVersion = useCallback((title?: string) => {
    setStatusMessage("Starting a new idea version...");
    vscode.postMessage({
      type: "CREATE_NEW_VERSION_REQUEST",
      payload: title ? { title } : undefined,
    });
  }, []);

  // Switch active workspace to a past idea version
  const switchVersion = useCallback((versionId: string) => {
    setStatusMessage(`Switching to ${versionId}...`);
    vscode.postMessage({
      type: "SWITCH_VERSION_REQUEST",
      payload: { versionId },
    });
  }, []);

  // Save a revision snapshot into docs/aidlc/<idea>/history/vN/
  const saveVersionSnapshot = useCallback(() => {
    setStatusMessage("Saving revision snapshot...");
    vscode.postMessage({
      type: "SAVE_VERSION_SNAPSHOT_REQUEST",
    });
  }, []);

  // Reset entire workflow back to a new version (non-destructive)
  const resetWorkflow = useCallback(() => {
    createNewVersion();
  }, [createNewVersion]);

  // Update Settings
  const updateSettings = useCallback((newSettings: AISettings) => {
    vscode.postMessage({
      type: "UPDATE_SETTINGS_REQUEST",
      payload: { settings: newSettings },
    });
  }, []);

  return {
    stages,
    activeStageId,
    setActiveStageId,
    settings,
    versions,
    activeVersionId,
    isGenerating,
    generatingStageId,
    statusMessage,
    isHydrated,
    generateStage,
    saveDoc,
    updateContent,
    approveAndNext,
    clearStage,
    createNewVersion,
    switchVersion,
    saveVersionSnapshot,
    resetWorkflow,
    updateSettings,
  };
}

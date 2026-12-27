import React, { useState } from "react";
import { useAppState } from "./state/useAppState";
import { Stepper } from "./components/Stepper";
import { StageWorkArea } from "./components/StageWorkArea";
import { SettingsModal } from "./components/SettingsModal";

export const App: React.FC = () => {
  const {
    stages,
    activeStageId,
    setActiveStageId,
    settings,
    versions,
    activeVersionId,
    isGenerating,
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
    updateSettings,
  } = useAppState();

  const [showSettings, setShowSettings] = useState(false);

  const activeStage = stages[activeStageId];
  const sortedVersions = [...versions].sort((a, b) => b.versionNumber - a.versionNumber);

  return (
    <div
      style={{
        padding: "1rem 1.25rem",
        fontFamily: "var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif)",
        color: "var(--vscode-foreground)",
        maxWidth: "1200px",
        margin: "0 auto",
      }}
    >
      {/* App Header */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid var(--vscode-panel-border, #333)",
          paddingBottom: "0.75rem",
          marginBottom: "0.5rem",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.3rem", color: "var(--vscode-editor-foreground)" }}>
            AIDLC Companion
          </h2>
          <div style={{ fontSize: "0.8rem", opacity: 0.8, marginTop: "2px" }}>
            AI-Driven Development Lifecycle Manager
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          {/* Past Idea Selector */}
          {sortedVersions.length > 0 && (
            <select
              aria-label="Select idea"
              value={activeVersionId || sortedVersions[0].id}
              disabled={isGenerating}
              onChange={(e) => {
                const nextId = e.target.value;
                if (nextId && nextId !== activeVersionId) {
                  switchVersion(nextId);
                }
              }}
              style={{
                padding: "4px 8px",
                backgroundColor: "var(--vscode-dropdown-background, #3c3c3c)",
                color: "var(--vscode-dropdown-foreground, #f0f0f0)",
                border: "1px solid var(--vscode-dropdown-border, #555)",
                borderRadius: "3px",
                fontSize: "0.8rem",
                maxWidth: "240px",
                cursor: isGenerating ? "not-allowed" : "pointer",
              }}
            >
              {sortedVersions.map((v) => {
                const progress =
                  typeof v.completedStages === "number" ? ` (${v.completedStages}/6)` : "";
                const snapCount = v.snapshots?.length ? ` · ${v.snapshots.length}v` : "";
                return (
                  <option key={v.id} value={v.id}>
                    {v.title}
                    {progress}
                    {snapCount}
                  </option>
                );
              })}
            </select>
          )}

          {/* Save Revision Snapshot Button (history/vN/) */}
          {sortedVersions.length > 0 && (
            <button
              onClick={() => saveVersionSnapshot()}
              disabled={isGenerating}
              title="Archive a snapshot of the current idea into history/vN/"
              style={{
                padding: "4px 8px",
                background: "none",
                border: "1px solid var(--vscode-button-border, #444)",
                color: "var(--vscode-foreground)",
                borderRadius: "3px",
                cursor: isGenerating ? "not-allowed" : "pointer",
                fontSize: "0.8rem",
                opacity: isGenerating ? 0.6 : 1,
              }}
            >
              + New Version
            </button>
          )}

          {/* New Idea Button (creates a new folder under docs/aidlc/<slug>/) */}
          <button
            onClick={() => createNewVersion()}
            disabled={isGenerating}
            title="Save current idea and start a new version"
            style={{
              padding: "4px 8px",
              background: "none",
              border: "1px solid var(--vscode-button-border, #444)",
              color: "var(--vscode-foreground)",
              borderRadius: "3px",
              cursor: isGenerating ? "not-allowed" : "pointer",
              fontSize: "0.8rem",
              opacity: isGenerating ? 0.6 : 1,
            }}
          >
            + New Idea
          </button>

          {/* Provider Badge */}
          <span
            style={{
              fontSize: "0.75rem",
              padding: "3px 8px",
              backgroundColor: "rgba(0, 122, 204, 0.15)",
              color: "var(--vscode-terminal-ansiCyan, #569cd6)",
              border: "1px solid var(--vscode-focusBorder, #007acc)",
              borderRadius: "3px",
              fontWeight: 500,
            }}
          >
            AI: {settings.provider.toUpperCase()}
          </span>

          {/* Sync Indicator */}
          <span
            style={{
              fontSize: "0.75rem",
              color: isHydrated ? "#4ec9b0" : "#dcdcaa",
            }}
          >
            {isHydrated ? "● Synced" : "○ Syncing..."}
          </span>

          {/* Settings Button */}
          <button
            onClick={() => setShowSettings(true)}
            title="Configure AI Provider"
            style={{
              padding: "4px 8px",
              background: "none",
              border: "1px solid var(--vscode-button-border, #444)",
              color: "var(--vscode-foreground)",
              borderRadius: "3px",
              cursor: "pointer",
              fontSize: "0.85rem",
            }}
          >
            ⚙️ Settings
          </button>
        </div>
      </header>

      {/* Status Alert Bar */}
      {statusMessage && (
        <div
          style={{
            padding: "6px 12px",
            backgroundColor: "var(--vscode-inputValidation-infoBackground, #063b49)",
            border: "1px solid var(--vscode-inputValidation-infoBorder, #007acc)",
            borderRadius: "3px",
            fontSize: "0.8rem",
            marginBottom: "0.75rem",
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* 6-Stage Visual Stepper */}
      <Stepper
        stages={stages}
        activeStageId={activeStageId}
        onSelectStage={setActiveStageId}
      />

      {/* Active Stage Work Area */}
      {activeStage && (
        <StageWorkArea
          key={activeStage.id}
          stage={activeStage}
          allStages={stages}
          isGenerating={isGenerating}
          onGenerate={generateStage}
          onSaveDoc={saveDoc}
          onUpdateContent={updateContent}
          onApproveAndNext={approveAndNext}
          onClearStage={clearStage}
          onResetWorkflow={() => createNewVersion()}
        />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          currentSettings={settings}
          onSave={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};

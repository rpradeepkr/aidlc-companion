import React from "react";
import { StageId, StageData, STAGE_IDS, STAGE_METADATA } from "@aidlc/shared";

interface StepperProps {
  stages: Record<StageId, StageData>;
  activeStageId: StageId;
  onSelectStage: (stageId: StageId) => void;
}

export const Stepper: React.FC<StepperProps> = ({
  stages,
  activeStageId,
  onSelectStage,
}) => {
  return (
    <div
      style={{
        display: "flex",
        overflowX: "auto",
        gap: "0.5rem",
        padding: "0.75rem 0",
        borderBottom: "1px solid var(--vscode-panel-border, #333)",
        marginBottom: "1rem",
      }}
    >
      {STAGE_IDS.map((id, index) => {
        const stage = stages[id];
        const isActive = activeStageId === id;
        const status = stage?.status || "not_started";

        let statusColor = "var(--vscode-descriptionForeground, #888)";
        let statusBadge = "○";
        if (status === "approved") {
          statusColor = "var(--vscode-terminal-ansiGreen, #4ec9b0)";
          statusBadge = "✓";
        } else if (status === "in_progress") {
          statusColor = "var(--vscode-terminal-ansiYellow, #dcdcaa)";
          statusBadge = "◑";
        }

        return (
          <button
            key={id}
            onClick={() => onSelectStage(id)}
            style={{
              flex: "1 1 auto",
              minWidth: "120px",
              padding: "8px 10px",
              backgroundColor: isActive
                ? "var(--vscode-list-activeSelectionBackground, #094771)"
                : "var(--vscode-editor-background, #252526)",
              color: isActive
                ? "var(--vscode-list-activeSelectionForeground, #fff)"
                : "var(--vscode-foreground)",
              border: isActive
                ? "1px solid var(--vscode-focusBorder, #007acc)"
                : "1px solid var(--vscode-panel-border, #3c3c3c)",
              borderRadius: "4px",
              cursor: "pointer",
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              transition: "all 0.15s ease",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "0.75rem",
              }}
            >
              <span style={{ opacity: 0.7 }}>Stage {index + 1}</span>
              <span style={{ color: statusColor, fontWeight: "bold" }}>
                {statusBadge} {status === "approved" ? "Done" : status === "in_progress" ? "Draft" : "Empty"}
              </span>
            </div>
            <div
              style={{
                fontSize: "0.85rem",
                fontWeight: isActive ? 600 : 500,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {STAGE_METADATA[id].title.replace(/^\d+\.\s*/, "")}
            </div>
          </button>
        );
      })}
    </div>
  );
};

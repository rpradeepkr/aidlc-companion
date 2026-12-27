import React, { useState } from "react";
import {
  StageId,
  StageData,
  STAGE_METADATA,
  STAGE_IDS,
} from "@aidlc/shared";
import { MarkdownViewer } from "./MarkdownViewer";

interface StageWorkAreaProps {
  stage: StageData;
  allStages: Record<StageId, StageData>;
  isGenerating: boolean;
  onGenerate: (stageId: StageId, extraInstructions?: string) => void;
  onSaveDoc: (stageId: StageId, content: string) => void;
  onUpdateContent: (stageId: StageId, content: string) => void;
  onApproveAndNext: (stageId: StageId) => void;
  onClearStage?: (stageId: StageId) => void;
  onResetWorkflow?: () => void;
}

export const StageWorkArea: React.FC<StageWorkAreaProps> = ({
  stage,
  allStages,
  isGenerating,
  onGenerate,
  onSaveDoc,
  onUpdateContent,
  onApproveAndNext,
  onClearStage,
  onResetWorkflow,
}) => {
  const [extraInstructions, setExtraInstructions] = useState("");
  const [viewMode, setViewMode] = useState<"preview" | "edit" | "split">("preview");
  const [showConfirmClear, setShowConfirmClear] = useState(false);
  const [showConfirmReset, setShowConfirmReset] = useState(false);

  // Whenever the active stage changes, ensure instructions and view mode start fresh
  React.useEffect(() => {
    setExtraInstructions("");
    setViewMode("preview");
    setShowConfirmClear(false);
    setShowConfirmReset(false);
  }, [stage.id]);

  const meta = STAGE_METADATA[stage.id];
  const stageIndex = STAGE_IDS.indexOf(stage.id);
  const isFinalStage = stageIndex === STAGE_IDS.length - 1;
  const priorCompletedStages = STAGE_IDS.slice(0, stageIndex).filter(
    (id) => allStages[id]?.content?.trim().length > 0
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {/* Header & Meta */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <div>
          <h3 style={{ margin: "0 0 0.25rem 0", color: "var(--vscode-editor-foreground)" }}>
            {meta.title}
          </h3>
          <span
            style={{
              fontSize: "0.8rem",
              padding: "2px 8px",
              backgroundColor: "var(--vscode-badge-background, #2d2d2d)",
              color: "var(--vscode-badge-foreground, #ccc)",
              borderRadius: "3px",
              fontFamily: "monospace",
            }}
          >
            docs/aidlc/{meta.filename}
          </span>
        </div>

        {/* Toolbar & View Mode Toggle */}
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          {stage.content?.trim() && (
            showConfirmClear ? (
              <div style={{ display: "flex", gap: "0.25rem", alignItems: "center" }}>
                <button
                  onClick={() => {
                    onClearStage?.(stage.id);
                    setExtraInstructions("");
                    setShowConfirmClear(false);
                  }}
                  style={{
                    padding: "4px 8px",
                    fontSize: "0.8rem",
                    border: "none",
                    borderRadius: "3px",
                    cursor: "pointer",
                    backgroundColor: "var(--vscode-inputValidation-errorBackground, #a80000)",
                    color: "#ffffff",
                    fontWeight: 600,
                  }}
                >
                  ⚠️ Confirm Clear?
                </button>
                <button
                  onClick={() => setShowConfirmClear(false)}
                  style={{
                    padding: "4px 8px",
                    fontSize: "0.8rem",
                    border: "1px solid var(--vscode-button-border, #444)",
                    borderRadius: "3px",
                    cursor: "pointer",
                    backgroundColor: "transparent",
                    color: "var(--vscode-foreground)",
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowConfirmClear(true)}
                title="Clear generated content and start fresh"
                style={{
                  padding: "4px 8px",
                  fontSize: "0.8rem",
                  border: "1px solid var(--vscode-button-border, #444)",
                  borderRadius: "3px",
                  cursor: "pointer",
                  backgroundColor: "transparent",
                  color: "var(--vscode-errorForeground, #f48771)",
                }}
              >
                🧹 Clear & Start Fresh
              </button>
            )
          )}

          <div style={{ display: "flex", gap: "0.25rem" }}>
            {(["preview", "edit", "split"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                style={{
                  padding: "4px 10px",
                  fontSize: "0.8rem",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  backgroundColor:
                    viewMode === mode
                      ? "var(--vscode-button-background, #007acc)"
                      : "var(--vscode-editor-background, #252526)",
                  color:
                    viewMode === mode
                      ? "var(--vscode-button-foreground, #fff)"
                      : "var(--vscode-foreground)",
                  textTransform: "capitalize",
                }}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Context Accumulator Ribbon */}
      {stageIndex > 0 && (
        <div
          style={{
            fontSize: "0.8rem",
            padding: "6px 10px",
            backgroundColor: "rgba(78, 201, 176, 0.08)",
            borderLeft: "3px solid #4ec9b0",
            borderRadius: "2px",
          }}
        >
          <strong>Context Chain:</strong>{" "}
          {priorCompletedStages.length > 0 ? (
            priorCompletedStages.map((id) => STAGE_METADATA[id].title.split(". ")[1]).join(" ➔ ")
          ) : (
            <span style={{ opacity: 0.7 }}>No earlier stage content detected yet.</span>
          )}
        </div>
      )}

      {/* Previous Idea Notice for Stage 1 */}
      {stage.id === "idea" && stage.content?.trim() && (
        <div
          style={{
            fontSize: "0.8rem",
            padding: "8px 12px",
            backgroundColor: "rgba(0, 122, 204, 0.12)",
            borderLeft: "3px solid #007acc",
            borderRadius: "3px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>
            💡 <strong>Previous Idea Loaded:</strong> Type a new idea below and click <strong>✨ Generate Fresh Idea</strong> to replace it and reset all downstream tabs, or click <strong>🧹 Clear & Start Fresh</strong>.
          </span>
        </div>
      )}

      {/* AI Prompt / Instruction Input */}
      <div
        style={{
          display: "flex",
          gap: "0.5rem",
          alignItems: "flex-start",
          backgroundColor: "var(--vscode-editor-background, #1e1e1e)",
          padding: "0.75rem",
          border: "1px solid var(--vscode-panel-border, #3c3c3c)",
          borderRadius: "4px",
        }}
      >
        <textarea
          value={extraInstructions}
          onChange={(e) => setExtraInstructions(e.target.value)}
          placeholder={
            stage.id === "idea"
              ? "Enter your natural-language project idea, target audience, and key goals..."
              : "Optional: specify technical stack, architecture constraints, or focus areas..."
          }
          rows={2}
          style={{
            flex: 1,
            padding: "8px",
            backgroundColor: "var(--vscode-input-background, #252526)",
            color: "var(--vscode-input-foreground)",
            border: "1px solid var(--vscode-input-border, #3c3c3c)",
            borderRadius: "3px",
            fontSize: "0.85rem",
            resize: "vertical",
          }}
        />
        <button
          onClick={() => onGenerate(stage.id, extraInstructions)}
          disabled={isGenerating}
          style={{
            padding: "8px 16px",
            height: "100%",
            backgroundColor: isGenerating
              ? "var(--vscode-button-secondaryBackground, #555)"
              : "var(--vscode-button-background, #007acc)",
            color: "var(--vscode-button-foreground, #fff)",
            border: "none",
            borderRadius: "3px",
            cursor: isGenerating ? "not-allowed" : "pointer",
            fontWeight: 600,
            whiteSpace: "nowrap",
          }}
        >
          {isGenerating
            ? "⏳ Generating..."
            : stage.id === "idea" && stage.content?.trim()
            ? "✨ Generate Fresh Idea"
            : "✨ Generate"}
        </button>
      </div>

      {/* Editor & Preview Area */}
      <div style={{ minHeight: "350px" }}>
        {viewMode === "preview" && <MarkdownViewer content={stage.content} />}

        {viewMode === "edit" && (
          <textarea
            value={stage.content}
            onChange={(e) => onUpdateContent(stage.id, e.target.value)}
            placeholder="Markdown content will appear here once generated, or you can write manually..."
            style={{
              width: "100%",
              height: "450px",
              boxSizing: "border-box",
              padding: "1rem",
              backgroundColor: "var(--vscode-editor-background)",
              color: "var(--vscode-editor-foreground)",
              border: "1px solid var(--vscode-panel-border, #333)",
              borderRadius: "4px",
              fontFamily: "var(--vscode-editor-font-family, monospace)",
              fontSize: "0.85rem",
              lineHeight: "1.5",
              resize: "vertical",
            }}
          />
        )}

        {viewMode === "split" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <textarea
              value={stage.content}
              onChange={(e) => onUpdateContent(stage.id, e.target.value)}
              placeholder="Edit Markdown..."
              style={{
                width: "100%",
                height: "450px",
                boxSizing: "border-box",
                padding: "0.75rem",
                backgroundColor: "var(--vscode-editor-background)",
                color: "var(--vscode-editor-foreground)",
                border: "1px solid var(--vscode-panel-border, #333)",
                borderRadius: "4px",
                fontFamily: "var(--vscode-editor-font-family, monospace)",
                fontSize: "0.85rem",
                resize: "none",
              }}
            />
            <div style={{ maxHeight: "450px", overflowY: "auto" }}>
              <MarkdownViewer content={stage.content} />
            </div>
          </div>
        )}
      </div>

      {/* Final Stage Completion Card */}
      {isFinalStage && stage.status === "approved" && (
        <div
          style={{
            backgroundColor: "rgba(78, 201, 176, 0.12)",
            border: "1px solid #4ec9b0",
            borderRadius: "6px",
            padding: "1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div>
            <h4 style={{ margin: "0 0 0.25rem 0", color: "#4ec9b0", fontSize: "1rem" }}>
              🎉 AIDLC Lifecycle Complete!
            </h4>
            <div style={{ fontSize: "0.85rem", opacity: 0.9 }}>
              All 6 stages have been successfully generated and saved to <code>docs/aidlc/</code>.
              Ready to begin another project idea?
            </div>
          </div>
          {showConfirmReset ? (
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <button
                onClick={() => {
                  onResetWorkflow?.();
                  setShowConfirmReset(false);
                }}
                style={{
                  padding: "8px 14px",
                  backgroundColor: "var(--vscode-inputValidation-errorBackground, #a80000)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                }}
              >
                ⚠️ Confirm Reset All?
              </button>
              <button
                onClick={() => setShowConfirmReset(false)}
                style={{
                  padding: "8px 12px",
                  backgroundColor: "transparent",
                  border: "1px solid var(--vscode-button-border, #444)",
                  color: "var(--vscode-foreground)",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "0.85rem",
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowConfirmReset(true)}
              style={{
                padding: "8px 16px",
                backgroundColor: "var(--vscode-button-background, #007acc)",
                color: "#ffffff",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: "0.85rem",
              }}
            >
              🚀 Start New Idea / Reset Workflow
            </button>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingTop: "0.75rem",
          borderTop: "1px solid var(--vscode-panel-border, #333)",
        }}
      >
        <button
          onClick={() => onSaveDoc(stage.id, stage.content)}
          disabled={!stage.content || !stage.content.trim()}
          style={{
            padding: "8px 14px",
            backgroundColor: "var(--vscode-button-secondaryBackground, #3a3d41)",
            color: "var(--vscode-button-secondaryForeground, #fff)",
            border: "none",
            borderRadius: "3px",
            cursor: stage.content?.trim() ? "pointer" : "not-allowed",
            opacity: stage.content?.trim() ? 1 : 0.5,
            fontWeight: 500,
          }}
        >
          💾 Save to docs/aidlc/{meta.filename}
        </button>

        <button
          onClick={() => onApproveAndNext(stage.id)}
          disabled={!stage.content || !stage.content.trim()}
          style={{
            padding: "8px 18px",
            backgroundColor: "var(--vscode-terminal-ansiGreen, #388a34)",
            color: "#ffffff",
            border: "none",
            borderRadius: "3px",
            cursor: stage.content?.trim() ? "pointer" : "not-allowed",
            opacity: stage.content?.trim() ? 1 : 0.5,
            fontWeight: 600,
          }}
        >
          {isFinalStage
            ? stage.status === "approved"
              ? "✅ Stage Approved"
              : "✅ Approve & Complete Lifecycle 🎉"
            : "✅ Approve & Next Stage ➔"}
        </button>
      </div>
    </div>
  );
};

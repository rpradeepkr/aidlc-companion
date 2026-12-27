import React, { useEffect, useState, useRef } from "react";
import type { Mermaid } from "mermaid";
import { cleanMermaidCode } from "@aidlc/shared";
import { vscode } from "../vscode";

interface MermaidBlockProps {
  code: string;
}

// Lazy-load Mermaid (~3 MB) only when a diagram is actually rendered,
// keeping the initial webview bundle small and the panel fast to open.
let mermaidPromise: Promise<Mermaid> | undefined;
function loadMermaid(): Promise<Mermaid> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then(({ default: mermaid }) => {
      const isLight = document.body.classList.contains("vscode-light");
      mermaid.initialize({
        startOnLoad: false,
        theme: isLight ? "default" : "dark",
        securityLevel: "strict",
        fontFamily: "var(--vscode-editor-font-family, sans-serif)",
      });
      return mermaid;
    });
  }
  return mermaidPromise;
}

/**
 * Defensive SVG sanitizer to strip dangerous script tags or event handlers
 * prior to rendering via dangerouslySetInnerHTML.
 */
function sanitizeSvg(rawSvg: string): string {
  if (!rawSvg) return "";
  return rawSvg
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/\bon\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, "")
    .replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"');
}

export const MermaidBlock: React.FC<MermaidBlockProps> = ({ code }) => {
  const [viewMode, setViewMode] = useState<"diagram" | "code">("diagram");
  const [svgHtml, setSvgHtml] = useState<string>("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showLiveConfirm, setShowLiveConfirm] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isMounted = true;
    const cleanCode = cleanMermaidCode(code);

    if (!cleanCode) {
      setSvgHtml("");
      setRenderError(null);
      return;
    }

    const renderDiagram = async () => {
      try {
        const mermaid = await loadMermaid();
        // Validate diagram syntax first
        await mermaid.parse(cleanCode);

        // Safe alphanumeric render ID
        const renderId = `m${Math.random().toString(36).substring(2, 8)}${Date.now()}`;
        const { svg } = await mermaid.render(renderId, cleanCode);

        if (isMounted) {
          setSvgHtml(sanitizeSvg(svg));
          setRenderError(null);
        }
      } catch (err: unknown) {
        // Remove any stray error DOM elements mermaid might have appended to body
        try {
          const strays = document.querySelectorAll('[id^="dmermaid"], [id^="dm"]');
          strays.forEach((el) => el.remove());
        } catch {
          // ignore DOM cleanup errors
        }

        if (isMounted) {
          const msg = (err as Error)?.message || "Failed to render Mermaid diagram";
          setRenderError(msg);
        }
      }
    };

    renderDiagram();

    return () => {
      isMounted = false;
    };
  }, [code]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenLiveClick = () => {
    setShowLiveConfirm(true);
  };

  const confirmAndOpenMermaidLive = () => {
    setShowLiveConfirm(false);
    try {
      const state = {
        code,
        mermaid: { theme: "dark" },
        autoSync: true,
        updateDiagram: true,
      };
      const json = JSON.stringify(state);
      const encoded = btoa(unescape(encodeURIComponent(json)));
      vscode.postMessage({
        type: "OPEN_EXTERNAL_REQUEST",
        payload: { url: `https://mermaid.live/edit#base64:${encoded}` },
      });
    } catch {
      vscode.postMessage({ type: "OPEN_EXTERNAL_REQUEST", payload: { url: "https://mermaid.live" } });
    }
  };

  return (
    <div
      style={{
        margin: "1rem 0",
        border: "1px solid var(--vscode-focusBorder, #007acc)",
        borderRadius: "6px",
        overflow: "hidden",
        backgroundColor: "var(--vscode-editor-background, #1e1e1e)",
      }}
    >
      {/* Header Toolbar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "6px 10px",
          backgroundColor: "rgba(0, 122, 204, 0.15)",
          borderBottom: "1px solid var(--vscode-panel-border, #333)",
          fontSize: "0.8rem",
          fontWeight: 600,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span>📊 Architecture Diagram</span>
          <div style={{ display: "flex", gap: "2px", marginLeft: "0.5rem" }}>
            <button
              onClick={() => setViewMode("diagram")}
              style={{
                padding: "2px 8px",
                fontSize: "0.75rem",
                borderRadius: "3px",
                border: "none",
                cursor: "pointer",
                backgroundColor:
                  viewMode === "diagram"
                    ? "var(--vscode-button-background, #007acc)"
                    : "transparent",
                color:
                  viewMode === "diagram"
                    ? "var(--vscode-button-foreground, #fff)"
                    : "var(--vscode-foreground)",
              }}
            >
              Visual Diagram
            </button>
            <button
              onClick={() => setViewMode("code")}
              style={{
                padding: "2px 8px",
                fontSize: "0.75rem",
                borderRadius: "3px",
                border: "none",
                cursor: "pointer",
                backgroundColor:
                  viewMode === "code"
                    ? "var(--vscode-button-background, #007acc)"
                    : "transparent",
                color:
                  viewMode === "code"
                    ? "var(--vscode-button-foreground, #fff)"
                    : "var(--vscode-foreground)",
              }}
            >
              Source Code
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.4rem" }}>
          <button
            onClick={handleOpenLiveClick}
            title="Open in Mermaid Live Editor (external service)"
            style={{
              fontSize: "0.75rem",
              padding: "3px 8px",
              background: "none",
              border: "1px solid var(--vscode-button-border, #555)",
              color: "var(--vscode-foreground)",
              borderRadius: "3px",
              cursor: "pointer",
            }}
          >
            ↗ Mermaid.live
          </button>
          <button
            onClick={handleCopy}
            style={{
              fontSize: "0.75rem",
              padding: "3px 8px",
              background: "none",
              border: "1px solid var(--vscode-button-border, #555)",
              color: "var(--vscode-foreground)",
              borderRadius: "3px",
              cursor: "pointer",
            }}
          >
            {copied ? "✓ Copied" : "Copy Code"}
          </button>
        </div>
      </div>

      {/* External Transmission Warning Banner */}
      {showLiveConfirm && (
        <div
          style={{
            padding: "8px 12px",
            backgroundColor: "rgba(255, 193, 7, 0.12)",
            borderBottom: "1px solid var(--vscode-panel-border, #444)",
            fontSize: "0.8rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span>
            ⚠️ Opening in Mermaid.live will transmit your diagram structure to the external service <code>mermaid.live</code>. Continue?
          </span>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={confirmAndOpenMermaidLive}
              style={{
                padding: "3px 8px",
                fontSize: "0.75rem",
                cursor: "pointer",
                backgroundColor: "var(--vscode-button-background, #007acc)",
                color: "var(--vscode-button-foreground, #fff)",
                border: "none",
                borderRadius: "3px",
              }}
            >
              Yes, Open
            </button>
            <button
              onClick={() => setShowLiveConfirm(false)}
              style={{
                padding: "3px 8px",
                fontSize: "0.75rem",
                cursor: "pointer",
                background: "none",
                color: "var(--vscode-foreground)",
                border: "1px solid var(--vscode-button-border, #555)",
                borderRadius: "3px",
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Content Area */}
      {viewMode === "diagram" ? (
        <div style={{ padding: "1rem", overflowX: "auto" }}>
          {renderError ? (
            <div>
              <div
                style={{
                  padding: "0.5rem 0.75rem",
                  backgroundColor: "rgba(241, 76, 76, 0.1)",
                  border: "1px solid var(--vscode-inputValidation-errorBorder, #f14c4c)",
                  borderRadius: "4px",
                  fontSize: "0.8rem",
                  color: "var(--vscode-inputValidation-errorForeground, #f48771)",
                  marginBottom: "0.5rem",
                }}
              >
                ⚠️ Diagram syntax still streaming or has parsing issues. Showing raw code:
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: "0.75rem",
                  backgroundColor: "var(--vscode-textCodeBlock-background, #1e1e1e)",
                  fontSize: "0.85rem",
                  fontFamily: "var(--vscode-editor-font-family, monospace)",
                }}
              >
                <code>{code}</code>
              </pre>
            </div>
          ) : svgHtml ? (
            <div
              ref={containerRef}
              dangerouslySetInnerHTML={{ __html: svgHtml }}
              style={{
                display: "flex",
                justifyContent: "center",
                backgroundColor: "rgba(0, 0, 0, 0.2)",
                padding: "1rem",
                borderRadius: "4px",
                minHeight: "150px",
              }}
            />
          ) : (
            <div style={{ textAlign: "center", padding: "1rem", opacity: 0.7, fontSize: "0.85rem" }}>
              Rendering diagram...
            </div>
          )}
        </div>
      ) : (
        <pre
          style={{
            margin: 0,
            padding: "0.75rem 1rem",
            backgroundColor: "var(--vscode-textCodeBlock-background, #1e1e1e)",
            overflowX: "auto",
            fontSize: "0.85rem",
            fontFamily: "var(--vscode-editor-font-family, monospace)",
          }}
        >
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
};

import React, { useState } from "react";
import { MermaidBlock } from "./MermaidBlock";

interface MarkdownViewerProps {
  content: string;
}

function renderFormattedInline(text: string): React.ReactNode {
  if (!text) return "";

  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`b-${match.index}`}>{token.slice(2, -2)}</strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${match.index}`}
          style={{
            backgroundColor: "var(--vscode-textCodeBlock-background, rgba(255,255,255,0.1))",
            padding: "2px 5px",
            borderRadius: "3px",
            fontFamily: "var(--vscode-editor-font-family, monospace)",
            fontSize: "0.85em",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length === 1 && typeof parts[0] === "string" ? parts[0] : parts;
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({ content }) => {
  if (!content || !content.trim()) {
    return (
      <div
        style={{
          padding: "2rem",
          textAlign: "center",
          color: "var(--vscode-descriptionForeground, #888)",
          fontStyle: "italic",
        }}
      >
        No content generated yet. Click "Generate with AI" or enter description above.
      </div>
    );
  }

  // Parse lines to provide formatted markdown rendering
  const lines = content.split("\n");
  const renderedElements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLang = "";
  let codeBlockContent: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Code block start / end
    if (line.trim().startsWith("```")) {
      if (inCodeBlock) {
        // End of code block
        const fullCode = codeBlockContent.join("\n");
        const isMermaid =
          codeBlockLang.toLowerCase().includes("mermaid") ||
          codeBlockLang.toLowerCase().includes("diagram") ||
          codeBlockLang.toLowerCase().startsWith("flowchart") ||
          codeBlockLang.toLowerCase().startsWith("sequence") ||
          codeBlockLang.toLowerCase().startsWith("classdiagram") ||
          codeBlockLang.toLowerCase().startsWith("erdiagram") ||
          /^\s*(flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram|gantt|pie|gitGraph|journey|quadrantChart|requirementDiagram|sankey|xychart|C4)/i.test(
            fullCode.trim()
          );

        if (isMermaid) {
          renderedElements.push(
            <MermaidBlock key={`mermaid-${i}`} code={fullCode} />
          );
        } else {
          renderedElements.push(
            <CodeBlockView
              key={`code-${i}`}
              code={fullCode}
              lang={codeBlockLang || "text"}
            />
          );
        }
        inCodeBlock = false;
        codeBlockLang = "";
        codeBlockContent = [];
      } else {
        inCodeBlock = true;
        codeBlockLang = line.trim().replace(/^```/, "").trim();
        codeBlockContent = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockContent.push(line);
      continue;
    }

    // Un-fenced Mermaid diagram detection:
    // e.g. when LLM outputs `flowchart TD ...` without triple backticks
    const isMermaidStart =
      /^\s*(flowchart(\s+(TD|TB|BT|RL|LR))?|graph\s+(TD|TB|BT|RL|LR)|sequenceDiagram|classDiagram|erDiagram|stateDiagram|stateDiagram-v2|gantt|pie|gitGraph|journey|quadrantChart|requirementDiagram|sankey-beta|xychart-beta|C4Context)\b/i.test(
        line
      );
    if (isMermaidStart) {
      const diagramLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim().length > 0 &&
        !lines[i].trim().startsWith("#") &&
        !lines[i].trim().startsWith("```")
      ) {
        diagramLines.push(lines[i]);
        i++;
      }
      i--;
      const fullDiagram = diagramLines.join("\n");
      renderedElements.push(
        <MermaidBlock key={`mermaid-unfenced-${i}`} code={fullDiagram} />
      );
      continue;
    }

    // Markdown Tables: lines starting and ending with |
    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      i--; // Step back one because outer loop increments

      if (tableLines.length >= 2) {
        const headerRow = tableLines[0]
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim());
        // Row 1 is divider (|---|---|), skip it
        const dataRows = tableLines.slice(2).map((row) =>
          row
            .split("|")
            .slice(1, -1)
            .map((c) => c.trim())
        );

        renderedElements.push(
          <div key={`table-${i}`} style={{ overflowX: "auto", margin: "0.8rem 0" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.85rem",
                border: "1px solid var(--vscode-panel-border, #333)",
              }}
            >
              <thead>
                <tr style={{ backgroundColor: "var(--vscode-editorGroupHeader-tabsBackground, #2d2d2d)" }}>
                  {headerRow.map((h, colIdx) => (
                    <th
                      key={colIdx}
                      style={{
                        padding: "6px 12px",
                        border: "1px solid var(--vscode-panel-border, #333)",
                        textAlign: "left",
                        fontWeight: 600,
                      }}
                    >
                      {renderFormattedInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    {row.map((cell, cellIdx) => (
                      <td
                        key={cellIdx}
                        style={{
                          padding: "6px 12px",
                          border: "1px solid var(--vscode-panel-border, #333)",
                          verticalAlign: "top",
                        }}
                      >
                        {renderFormattedInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Headers
    if (line.startsWith("# ")) {
      renderedElements.push(
        <h1
          key={i}
          style={{
            borderBottom: "1px solid var(--vscode-panel-border, #333)",
            paddingBottom: "0.3rem",
            marginTop: "1.2rem",
            fontSize: "1.5rem",
          }}
        >
          {renderFormattedInline(line.replace("# ", ""))}
        </h1>
      );
    } else if (line.startsWith("## ")) {
      renderedElements.push(
        <h2
          key={i}
          style={{
            borderBottom: "1px solid var(--vscode-panel-border, #333)",
            paddingBottom: "0.2rem",
            marginTop: "1rem",
            fontSize: "1.25rem",
          }}
        >
          {renderFormattedInline(line.replace("## ", ""))}
        </h2>
      );
    } else if (line.startsWith("### ")) {
      renderedElements.push(
        <h3 key={i} style={{ marginTop: "0.8rem", fontSize: "1.1rem" }}>
          {renderFormattedInline(line.replace("### ", ""))}
        </h3>
      );
    } else if (/^[0-9]+\.\s+[A-Z][A-Za-z\s&/()-]{2,50}$/.test(line.trim())) {
      // Unprefixed numbered section headers e.g. "1. Executive Summary"
      renderedElements.push(
        <h2
          key={i}
          style={{
            borderBottom: "1px solid var(--vscode-panel-border, #333)",
            paddingBottom: "0.2rem",
            marginTop: "1rem",
            fontSize: "1.25rem",
          }}
        >
          {renderFormattedInline(line.trim())}
        </h2>
      );
    } else if (line.startsWith("- [ ] ") || line.startsWith("- [x] ")) {
      const isChecked = line.startsWith("- [x] ");
      renderedElements.push(
        <div key={i} style={{ display: "flex", gap: "0.5rem", margin: "0.2rem 0" }}>
          <input type="checkbox" readOnly checked={isChecked} />
          <span>{renderFormattedInline(line.replace(/- \[[ x]\] /, ""))}</span>
        </div>
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      renderedElements.push(
        <li key={i} style={{ marginLeft: "1.2rem", margin: "0.2rem 0" }}>
          {renderFormattedInline(line.replace(/^[-*]\s+/, ""))}
        </li>
      );
    } else if (line.startsWith("> ")) {
      renderedElements.push(
        <blockquote
          key={i}
          style={{
            borderLeft: "4px solid var(--vscode-textBlockQuote-border, #007acc)",
            margin: "0.5rem 0",
            padding: "0.4rem 0.8rem",
            backgroundColor: "var(--vscode-textBlockQuote-background, rgba(0,0,0,0.1))",
          }}
        >
          {renderFormattedInline(line.replace(/^>\s*/, ""))}
        </blockquote>
      );
    } else if (line.trim().length === 0) {
      renderedElements.push(<div key={i} style={{ height: "0.6rem" }} />);
    } else {
      renderedElements.push(
        <p key={i} style={{ margin: "0.3rem 0", lineHeight: "1.5" }}>
          {renderFormattedInline(line)}
        </p>
      );
    }
  }

  // If a code block was still open at the end of content
  if (inCodeBlock && codeBlockContent.length > 0) {
    const fullCode = codeBlockContent.join("\n");
    const isMermaid =
      codeBlockLang.toLowerCase().includes("mermaid") ||
      /^\s*(flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram|gantt|pie|gitGraph|journey|quadrantChart|requirementDiagram|sankey|xychart|C4)/i.test(
        fullCode.trim()
      );

    if (isMermaid) {
      renderedElements.push(
        <MermaidBlock key="mermaid-unclosed" code={fullCode} />
      );
    } else {
      renderedElements.push(
        <CodeBlockView
          key="code-unclosed"
          code={fullCode}
          lang={codeBlockLang || "text"}
        />
      );
    }
  }

  return (
    <div
      style={{
        padding: "1rem",
        backgroundColor: "var(--vscode-editor-background)",
        borderRadius: "4px",
        border: "1px solid var(--vscode-panel-border, #333)",
        overflowY: "auto",
        maxHeight: "550px",
      }}
    >
      {renderedElements}
    </div>
  );
};

const CodeBlockView: React.FC<{ code: string; lang: string }> = ({
  code,
  lang,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      style={{
        margin: "0.8rem 0",
        border: "1px solid var(--vscode-panel-border, #333)",
        borderRadius: "4px",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "4px 8px",
          backgroundColor: "var(--vscode-editorGroupHeader-tabsBackground, #2d2d2d)",
          fontSize: "0.75rem",
          fontWeight: 600,
        }}
      >
        <span>{lang.toUpperCase()}</span>
        <button
          onClick={handleCopy}
          style={{
            fontSize: "0.7rem",
            padding: "2px 8px",
            background: "none",
            border: "1px solid var(--vscode-button-border, #555)",
            color: "var(--vscode-foreground)",
            borderRadius: "2px",
            cursor: "pointer",
          }}
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <pre
        style={{
          margin: 0,
          padding: "0.75rem",
          backgroundColor: "var(--vscode-textCodeBlock-background, #1e1e1e)",
          overflowX: "auto",
          fontSize: "0.85rem",
          fontFamily: "var(--vscode-editor-font-family, monospace)",
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
};

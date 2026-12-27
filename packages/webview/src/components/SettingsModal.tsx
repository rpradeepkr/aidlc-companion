import React, { useState, useEffect } from "react";
import {
  AISettings,
  AIProviderType,
  safeParseExtensionMessage,
  isValidBaseUrl,
} from "@aidlc/shared";
import { vscode } from "../vscode";

interface SettingsModalProps {
  currentSettings: AISettings;
  onSave: (settings: AISettings) => void;
  onClose: () => void;
}

interface VendorPreset {
  name: string;
  provider: AIProviderType;
  baseUrl: string;
  defaultModel: string;
}

const POPULAR_PRESETS: VendorPreset[] = [
  {
    name: "NVIDIA NIM",
    provider: "custom",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "meta/llama-3.1-70b-instruct",
  },
  {
    name: "DeepSeek",
    provider: "custom",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
  },
  {
    name: "Groq Cloud",
    provider: "custom",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
  },
  {
    name: "OpenRouter",
    provider: "custom",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "anthropic/claude-3.5-sonnet",
  },
  {
    name: "Together AI",
    provider: "custom",
    baseUrl: "https://api.together.xyz/v1",
    defaultModel: "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo",
  },
  {
    name: "LM Studio / Local vLLM",
    provider: "custom",
    baseUrl: "http://localhost:1234/v1",
    defaultModel: "local-model",
  },
  {
    name: "OpenAI (Official)",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentSettings,
  onSave,
  onClose,
}) => {
  const [provider, setProvider] = useState<AIProviderType>(currentSettings.provider);
  const [model, setModel] = useState(currentSettings.model || "");
  const [apiKey, setApiKey] = useState("");
  const [isKeyCleared, setIsKeyCleared] = useState(false);
  const [baseUrl, setBaseUrl] = useState(currentSettings.baseUrl || "");

  const hasExistingKey =
    provider === currentSettings.provider &&
    Boolean(currentSettings.hasApiKey) &&
    !isKeyCleared;

  // Connection testing state
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  // Listen for TEST_CONNECTION_RESPONSE
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const res = safeParseExtensionMessage(event.data);
      if (!res.success) return;

      const message = res.data;
      if (message.type === "TEST_CONNECTION_RESPONSE") {
        setIsTesting(false);
        setTestResult(message.payload);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const handleApplyPreset = (preset: VendorPreset) => {
    setProvider(preset.provider);
    setBaseUrl(preset.baseUrl);
    setModel(preset.defaultModel);
    setIsKeyCleared(false);
    setApiKey("");
    setTestResult(null);
  };

  const handleTestConnection = () => {
    if (baseUrl.trim() && !isValidBaseUrl(baseUrl.trim())) {
      setTestResult({
        success: false,
        message:
          "Invalid Base URL: Remote endpoints must use HTTPS. Plain HTTP is only permitted for localhost or loopback.",
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    const testSettings: AISettings = {
      provider,
      model: model.trim() || undefined,
      apiKey: apiKey.trim() || undefined,
      baseUrl: baseUrl.trim() || undefined,
    };

    // Safety fallback: if no response is received in 46 seconds, reset state
    const timer = setTimeout(() => {
      setIsTesting((prev) => {
        if (prev) {
          setTestResult({
            success: false,
            message:
              "Connection request timed out after 45s. The server may be under heavy load or queuing requests.",
          });
          return false;
        }
        return false;
      });
    }, 46000);

    vscode.postMessage({
      type: "TEST_CONNECTION_REQUEST",
      payload: { settings: testSettings },
    });
  };

  const handleSave = () => {
    if (baseUrl.trim() && !isValidBaseUrl(baseUrl.trim())) {
      setTestResult({
        success: false,
        message:
          "Invalid Base URL: Remote endpoints must use HTTPS. Plain HTTP is only permitted for localhost or loopback.",
      });
      return;
    }

    onSave({
      provider,
      model: model.trim() || undefined,
      apiKey: apiKey.trim() ? apiKey.trim() : undefined,
      clearApiKey: isKeyCleared ? true : undefined,
      baseUrl: baseUrl.trim() || undefined,
    });
    onClose();
  };

  const isCustomOrOpenAI = provider === "custom" || provider === "openai";

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.65)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 1000,
      }}
    >
      <div
        style={{
          width: "92%",
          maxWidth: "540px",
          backgroundColor: "var(--vscode-editor-background, #1e1e1e)",
          border: "1px solid var(--vscode-panel-border, #454545)",
          borderRadius: "6px",
          padding: "1.5rem",
          boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <h3 style={{ margin: 0, fontSize: "1.15rem" }}>⚙️ AI Provider & Endpoint Settings</h3>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "var(--vscode-foreground)",
              fontSize: "1.2rem",
              cursor: "pointer",
            }}
          >
            ×
          </button>
        </div>

        {/* Provider selection */}
        <div style={{ marginBottom: "1rem" }}>
          <label style={{ display: "block", marginBottom: "0.4rem", fontSize: "0.85rem", fontWeight: 600 }}>
            Provider Type:
          </label>
          <select
            value={provider}
            onChange={(e) => {
              const val = e.target.value as AIProviderType;
              setProvider(val);
              setTestResult(null);
              if (val === "openai" && !baseUrl) setBaseUrl("https://api.openai.com/v1");
              if (val === "ollama" && !baseUrl) setBaseUrl("http://localhost:11434");
            }}
            style={{
              width: "100%",
              padding: "8px",
              backgroundColor: "var(--vscode-dropdown-background, #252526)",
              color: "var(--vscode-dropdown-foreground)",
              border: "1px solid var(--vscode-dropdown-border, #3c3c3c)",
              borderRadius: "3px",
            }}
          >
            <option value="vscode-lm">VS Code Language Model API (Copilot / Default)</option>
            <option value="custom">Other Vendor / Custom Endpoint (DeepSeek, Groq, OpenRouter, etc.)</option>
            <option value="openai">OpenAI (Official)</option>
            <option value="anthropic">Anthropic Claude</option>
            <option value="gemini">Google Gemini</option>
            <option value="ollama">Local Ollama (Offline)</option>
          </select>
        </div>

        {/* Quick Presets for Custom / Other Vendors */}
        {isCustomOrOpenAI && (
          <div
            style={{
              marginBottom: "1rem",
              padding: "0.6rem 0.8rem",
              backgroundColor: "rgba(255, 255, 255, 0.04)",
              borderRadius: "4px",
              border: "1px dashed var(--vscode-panel-border, #444)",
            }}
          >
            <div style={{ fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.4rem", opacity: 0.85 }}>
              ⚡ Quick 1-Click Vendor Presets:
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {POPULAR_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => handleApplyPreset(p)}
                  style={{
                    padding: "3px 8px",
                    fontSize: "0.75rem",
                    backgroundColor: "var(--vscode-badge-background, #2d2d2d)",
                    color: "var(--vscode-badge-foreground, #ccc)",
                    border: "1px solid var(--vscode-panel-border, #444)",
                    borderRadius: "3px",
                    cursor: "pointer",
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {provider === "vscode-lm" && (
          <div style={{ padding: "0.75rem", backgroundColor: "rgba(0, 122, 204, 0.12)", borderRadius: "4px", marginBottom: "1rem", fontSize: "0.85rem" }}>
            💡 <strong>Zero-Config:</strong> Uses your active GitHub Copilot or VS Code Language Model extension. No API keys or base URLs required.
          </div>
        )}

        {/* Base URL (For Custom, OpenAI, Ollama, Anthropic) */}
        {(isCustomOrOpenAI || provider === "ollama" || provider === "anthropic") && (
          <div style={{ marginBottom: "0.85rem" }}>
            <label style={{ display: "block", marginBottom: "0.25rem", fontSize: "0.85rem", fontWeight: 500 }}>
              API Base URL / Endpoint:
            </label>
            <input
              type="text"
              value={baseUrl}
              placeholder={
                provider === "ollama"
                  ? "http://localhost:11434"
                  : provider === "anthropic"
                  ? "https://api.anthropic.com"
                  : "https://api.deepseek.com/v1 (or https://api.groq.com/openai/v1)"
              }
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestResult(null);
              }}
              style={inputStyle}
            />
          </div>
        )}

        {/* API Key (for non-vscode-lm and non-ollama) */}
        {provider !== "vscode-lm" && provider !== "ollama" && (
          <div style={{ marginBottom: "0.85rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.25rem",
              }}
            >
              <label style={{ fontSize: "0.85rem", fontWeight: 500 }}>
                API Key:
              </label>
              {hasExistingKey && (
                <button
                  type="button"
                  onClick={() => {
                    setIsKeyCleared(true);
                    setApiKey("");
                    setTestResult(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--vscode-inputValidation-errorForeground, #f48771)",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                    textDecoration: "underline",
                    padding: 0,
                  }}
                >
                  Clear Saved Key
                </button>
              )}
              {isKeyCleared && (
                <span
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--vscode-descriptionForeground, #aaa)",
                  }}
                >
                  (Key will be deleted on Save)
                </span>
              )}
            </div>
            <input
              type="password"
              value={apiKey}
              placeholder={
                hasExistingKey
                  ? "•••••••••••••••• (Saved in encrypted SecretStorage)"
                  : "Enter API key (e.g. sk-...)"
              }
              onChange={(e) => {
                setApiKey(e.target.value);
                setIsKeyCleared(false);
                setTestResult(null);
              }}
              style={inputStyle}
            />
          </div>
        )}

        {/* Model Name */}
        <div style={{ marginBottom: "1rem" }}>
          <label style={{ display: "block", marginBottom: "0.25rem", fontSize: "0.85rem", fontWeight: 500 }}>
            Model Identifier:
          </label>
          <input
            type="text"
            value={model}
            placeholder={
              provider === "gemini"
                ? "gemini-1.5-flash (or gemini-1.5-pro)"
                : provider === "anthropic"
                ? "claude-3-5-sonnet-20241022"
                : provider === "ollama"
                ? "llama3"
                : baseUrl.includes("nvidia.com")
                ? "meta/llama-3.1-70b-instruct"
                : "meta/llama-3.1-70b-instruct / deepseek-chat / gpt-4o"
            }
            onChange={(e) => {
              setModel(e.target.value);
              setTestResult(null);
            }}
            style={inputStyle}
          />
        </div>

        {/* Test Result Alert Banner */}
        {testResult && (
          <div
            style={{
              padding: "0.75rem",
              borderRadius: "4px",
              marginBottom: "1rem",
              fontSize: "0.85rem",
              backgroundColor: testResult.success
                ? "rgba(56, 138, 52, 0.15)"
                : "rgba(241, 76, 76, 0.15)",
              border: testResult.success
                ? "1px solid var(--vscode-terminal-ansiGreen, #388a34)"
                : "1px solid var(--vscode-inputValidation-errorBorder, #f14c4c)",
              color: testResult.success
                ? "var(--vscode-terminal-ansiGreen, #4ec9b0)"
                : "var(--vscode-inputValidation-errorForeground, #f48771)",
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: "2px" }}>
              {testResult.success
                ? `✓ Connection Successful (${testResult.latencyMs}ms)`
                : `✗ Connection Failed (${testResult.latencyMs}ms)`}
            </div>
            <div style={{ wordBreak: "break-word", opacity: 0.9 }}>
              {testResult.message}
            </div>
          </div>
        )}

        {/* Modal Action Buttons with Test Connection */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "1.25rem",
            paddingTop: "0.75rem",
            borderTop: "1px solid var(--vscode-panel-border, #333)",
          }}
        >
          {/* Test Connection Button */}
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isTesting}
            style={{
              padding: "7px 14px",
              backgroundColor: isTesting
                ? "var(--vscode-button-secondaryBackground, #555)"
                : "var(--vscode-button-secondaryBackground, #2d2d2d)",
              color: "var(--vscode-button-secondaryForeground, #fff)",
              border: "1px solid var(--vscode-button-border, #555)",
              borderRadius: "3px",
              cursor: isTesting ? "not-allowed" : "pointer",
              fontWeight: 500,
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            {isTesting ? "⏳ Testing Connection..." : "🔌 Test Connection"}
          </button>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              onClick={onClose}
              style={{
                padding: "6px 14px",
                background: "none",
                border: "1px solid var(--vscode-button-border, #555)",
                color: "var(--vscode-foreground)",
                borderRadius: "3px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              style={{
                padding: "6px 16px",
                backgroundColor: "var(--vscode-button-background, #007acc)",
                color: "var(--vscode-button-foreground, #fff)",
                border: "none",
                borderRadius: "3px",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px",
  backgroundColor: "var(--vscode-input-background, #1e1e1e)",
  color: "var(--vscode-input-foreground)",
  border: "1px solid var(--vscode-input-border, #3c3c3c)",
  borderRadius: "3px",
  fontSize: "0.85rem",
};

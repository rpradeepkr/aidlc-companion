# AIDLC Companion

> **AI-Driven Development Lifecycle VS Code Extension**

AIDLC Companion is an open-source development assistant that guides developers through the AI-assisted software lifecycle — from idea conception and requirements definition to architecture design, implementation planning, testing, and deployment.

---

## Key Features

- **Six-Stage Lifecycle**:
  1. *Idea Generation*: Refine raw thoughts into structured product concepts.
  2. *Requirements Engineering*: Produce functional and non-functional specifications.
  3. *Architecture Design*: Two-phase auto-chaining generating topology, tech stacks, and live interactive Mermaid diagrams.
  4. *Implementation Planning*: Generate phased, actionable engineering tasks.
  5. *Testing & Acceptance*: Acceptance criteria, unit/integration test specifications.
  6. *Deployment & Release*: CI/CD pipelines, containerization, and rollout plans.

- **Multi-Provider AI Engine**:
  - Zero-config VS Code Language Model API (`vscode.lm`, GitHub Copilot).
  - OpenAI Compatible endpoints (OpenAI, DeepSeek, Groq, Together, OpenRouter, NVIDIA NIM).
  - Anthropic Claude API.
  - Google Gemini API.
  - Local, offline models with Ollama (`http://localhost:11434`).

- **Architecture Visualizer**:
  - Built-in Mermaid preview with theme-adaptive visual rendering.
  - User consent check before opening external diagrams in Mermaid.live.

- **Markdown Export**:
  - Automatically exports deliverables to `docs/aidlc/` markdown files using the VS Code workspace filesystem API.

---

## Security & Privacy Highlights

- **Encrypted Credential Storage**: All API keys are held strictly in VS Code's encrypted `SecretStorage`. Keys are isolated per-provider and per-host, preventing cross-vendor key transmission.
- **Zero Plaintext Key Leakage**: Decrypted API keys are kept in the Extension Host Node.js background process and are never sent over IPC to the Webview.
- **Strict Transport Validation**: All remote endpoints must use `https://`. Plain `http://` is restricted strictly to local machine loopback addresses.
- **Workspace Protection**: Workflow state and settings are kept in VS Code internal storage (`workspaceState` / `globalState`), not in the repository. Only the exported Markdown deliverables are written to `docs/aidlc/`.
- **Workspace Trust**: Configured to respect VS Code Workspace Trust requirements.

---

## Development & Building

### Prerequisites

- Node.js (v18 or higher)
- npm or pnpm

### Build Instructions

```bash
# Install dependencies across workspaces
npm install

# Compile and build all packages (shared, extension, webview)
npm run build

# Run unit tests
npm test
```

### Packaging & Publishing

```bash
# Build everything and create packages/extension/aidlc-companion-<version>.vsix
npm run package

# Publish to the Visual Studio Marketplace (requires `vsce login <publisher>` or VSCE_PAT)
npm run publish:marketplace
```

The extension host is bundled with esbuild into `packages/extension/dist/extension.js`, and the React webview is built by Vite into `packages/extension/webview-dist/`, so the VSIX is self-contained.

### Debugging in VS Code

Press `F5` to start a new Extension Development Host window with the AIDLC Companion extension active. Run `AIDLC: Open Companion` from the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`).

---

## License

This project is open-source and released under the [MIT License](LICENSE).

# AIDLC Companion

**AI-Driven Development Lifecycle, right inside VS Code.**

AIDLC Companion walks you from a raw product idea to a deployable plan. Each stage builds on the previous one, and every deliverable is exported as Markdown into your workspace.

<!-- Add screenshots/GIFs here before publishing, e.g. ![Lifecycle stepper](images/screenshot-stepper.png) -->

## Features

### Six-stage lifecycle
1. **Idea Generation**: turn rough thoughts into a structured product concept.
2. **Requirements Engineering**: functional and non-functional specifications.
3. **Architecture Design**: two-phase generation of topology, tech stack, data schemas, APIs and security, with a **live Mermaid diagram**.
4. **Implementation Planning**: phased, actionable engineering tasks.
5. **Testing & Acceptance**: acceptance criteria and unit/integration test specs.
6. **Deployment & Release**: CI/CD, containerization and rollout plans.

### Bring your own model
| Provider | Setup |
|---|---|
| VS Code Language Model API (GitHub Copilot) | Nothing to configure; requires a signed-in Copilot (or compatible) extension |
| OpenAI-compatible (OpenAI, DeepSeek, Groq, Together, OpenRouter, NVIDIA NIM, …) | API key + optional base URL |
| Anthropic Claude | API key |
| Google Gemini | API key |
| Ollama (local / offline) | Runs against `http://localhost:11434` |

### Architecture visualizer
- Theme-aware Mermaid rendering with a Source/Diagram toggle.
- Optional "Open in Mermaid.live" (asks for confirmation first, because it sends the diagram to an external site).

### Markdown export
Each completed stage is saved to `docs/aidlc/<stage>.md` in your first workspace folder, ready to commit or share.

## Getting started

1. Open a folder (a trusted workspace is required).
2. Run **AIDLC: Open Companion** from the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`).
3. Open **Settings** in the companion panel and pick an AI provider (defaults to the VS Code Language Model API).
4. Describe your idea and generate each stage in order.

## Requirements
- VS Code **1.90** or newer.
- At least one AI provider: GitHub Copilot, an API key for a supported cloud provider, or a local Ollama install.

## Privacy & security
- **API keys** are stored in VS Code's encrypted `SecretStorage`, scoped per provider (and per host for custom endpoints). They stay in the extension host and are never sent to the webview.
- **Workflow state and settings** are kept in VS Code's internal extension storage, not in your repository.
- **Exported deliverables** are written as Markdown files to `docs/aidlc/` in your workspace. Add that folder to `.gitignore` if you don't want to commit them.
- **Network**: prompts are sent only to the AI provider you configure. Remote endpoints must use `https://`; plain `http://` is only allowed for loopback addresses (e.g. local Ollama).
- **Workspace Trust**: the extension is disabled in untrusted workspaces.

## Troubleshooting
- **"No language models found"**: sign in to GitHub Copilot, or switch to another provider in Settings.
- **Ollama connection errors**: make sure `ollama serve` is running and the model is pulled (`ollama pull llama3`).
- **Logs**: open the **Output** panel and select **AIDLC Companion**. Use *Developer: Set Log Level…* for more detail.

## Feedback
Report bugs and request features on the [issue tracker](https://github.com/rpradeepkr/aidlc-companion/issues).

## License
[MIT](LICENSE)

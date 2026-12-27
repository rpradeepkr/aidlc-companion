# Changelog

All notable changes to the **AIDLC Companion** extension are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## [0.0.1] - 2026-12-19

### Added
- Initial preview release.
- Six-stage AI-driven lifecycle: Idea → Requirements → Architecture → Implementation Plan → Testing → Deployment.
- Two-phase Architecture generation with live, theme-aware Mermaid diagrams.
- AI providers: VS Code Language Model API (GitHub Copilot), OpenAI-compatible endpoints, Anthropic Claude, Google Gemini, and local Ollama.
- Markdown export of every stage to `docs/aidlc/` in the workspace.
- API keys stored in VS Code `SecretStorage`; keys never reach the webview.
- "AIDLC Companion" log channel in the Output panel.

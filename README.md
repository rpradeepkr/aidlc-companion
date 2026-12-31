# AIDLC Companion

I built AIDLC Companion because starting a project with AI usually turns into a messy, unstructured chat. You bounce between asking for requirements, sketching an architecture, losing track of decisions, and manually copying stuff into docs.

This extension keeps that whole flow inside VS Code in six clear steps. Each step builds on the one before it, and every output gets saved cleanly as a Markdown file in your project so you actually own your specs.

**VS Extension UI**

<img width="1280" height="402" alt="image" src="https://github.com/user-attachments/assets/65836c35-31cc-4634-9d48-44ff4b466816" />

**Live Mermaid Diagram**

<img width="1209" height="583" alt="image" src="https://github.com/user-attachments/assets/db125858-cf86-4145-9989-5931cbfbcfa8" />


## How it works

1. **Idea:** Start with a rough thought and shape it into a clear problem statement and product concept.
2. **Requirements:** Break the concept down into functional and non-functional requirements.
3. **Architecture:** Maps out the system design, tech stack, and a live Mermaid diagram right in the panel (you can toggle the raw source or open it in Mermaid.live if needed).
4. **Implementation Plan:** Splits the design into phased, actionable tasks.
5. **Testing:** Covers acceptance criteria and test specs.
6. **Deployment:** Wraps up with CI/CD, containerization, and rollout notes.

Every finished stage exports straight to `docs/aidlc/<idea-slug>/` in your workspace (alongside a `manifest.json` index, `contract.json` for the Architecture Contract, and optional `history/vN/` snapshots), ready to review, tweak, or commit to Git.

## Pick your own AI model

Use whatever you already have access to:

- **VS Code Language Model API (GitHub Copilot):** Works out of the box if you're signed in.
- **OpenAI-compatible APIs:** Supports OpenAI, DeepSeek, Groq, Together, OpenRouter, NVIDIA NIM, or any custom endpoint.
- **Anthropic Claude & Google Gemini:** Just drop in your API key.
- **Ollama (local):** Run completely offline via `http://localhost:11434`.

## Security & privacy

- API keys are stored in VS Code's encrypted `SecretStorage`, scoped per provider (and per host for custom endpoints). They never leave the extension host and are never sent to the webview.
- Remote endpoints have to use `https://`. Plain `http://` is only allowed for local loopback (and `.local`) addresses like Ollama.
- The extension stays disabled in untrusted workspaces.
- Internal UI/workflow state lives in VS Code's storage rather than cluttering your repo (only your exported Markdown specs, `manifest.json`, `contract.json`, and saved snapshots live in `docs/aidlc/`).

## Trying it out locally

You'll need **Node.js 18+**, **npm**, and **VS Code 1.90+**.

```bash
npm install
npm run build
npm test
```

Open the project in VS Code and hit **F5** to launch an Extension Development Host window. From there, open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **AIDLC: Open Companion**.

To bundle a `.vsix` package:
Open the project in VS Code and hit **F5** to launch an Extension Development Host window. From there, open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **AIDLC: Open Companion**.

To bundle a `.vsix` package:

```bash
npm run package
```

## Feedback & license

If you run into a bug or have an idea for improving the workflow, feel free to open an issue.

Released under the [MIT License](LICENSE).
```

## Feedback & license

If you run into a bug or have an idea for improving the workflow, feel free to open an issue.

Released under the [MIT License](LICENSE).

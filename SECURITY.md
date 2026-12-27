# Security Policy

## Supported Versions

Please use the latest release of AIDLC Companion for security fixes.

| Version | Supported          |
| ------- | ------------------ |
| 0.0.x   | :white_check_mark: |

## Security Architecture & Data Flow

AIDLC Companion is designed with security and privacy as first-class considerations:

1. **Credential Isolation**:
   - API keys are stored exclusively using VS Code's encrypted `SecretStorage`.
   - Keys are isolated per-provider and per-endpoint host, preventing credential transmission to unassigned models or vendors.
   - Plaintext credentials are never transmitted to the Webview UI process.

2. **Workspace Isolation**:
   - Internal workflow state is managed through VS Code extension storage (`context.workspaceState`), and provider settings through `context.globalState`. Neither is written into the repository.
   - Stage deliverables are exported as Markdown files to `docs/aidlc/` in the first workspace folder, so you can review, commit, or `.gitignore` them.

3. **Transport Security**:
   - Remote AI endpoints require `https://` encryption. Plain `http://` is restricted strictly to local machine loopback addresses (`localhost`, `127.0.0.1`, `[::1]`).

4. **Workspace Trust**:
   - The extension respects VS Code Workspace Trust and requires a trusted workspace to run.

5. **Webview Hardening**:
   - Strict Content-Security-Policy with per-load script nonces; no network access from the webview (`connect-src 'none'`).
   - External links (e.g. Mermaid.live) are opened by the extension host via `vscode.env.openExternal`, HTTPS only, after explicit user confirmation.

## Reporting a Vulnerability

If you discover a security vulnerability within AIDLC Companion, please submit a report privately:

- **Email**: Open a security advisory on GitHub or contact the repository maintainers.
- Please include steps to reproduce the issue and any relevant environment details.
- We will acknowledge receipt of your vulnerability report within 48 hours and work with you to coordinate a timely patch.

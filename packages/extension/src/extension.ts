import * as vscode from "vscode";
import { AIDLCPanel } from "./panels/AIDLCPanel";
import { StorageService } from "./services/storage";
import { log, disposeLogger } from "./logger";

export function activate(context: vscode.ExtensionContext) {
  log.info("AIDLC Companion extension activated.");

  const storageService = new StorageService(context);

  const startCommand = vscode.commands.registerCommand("aidlc.start", () => {
    AIDLCPanel.render(context.extensionUri, storageService);
  });

  context.subscriptions.push(startCommand, { dispose: disposeLogger });
}

export function deactivate() {
  // Logger and command registrations are disposed via context.subscriptions.
}

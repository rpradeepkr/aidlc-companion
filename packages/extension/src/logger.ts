import * as vscode from "vscode";

/**
 * Central logger backed by a VS Code LogOutputChannel ("AIDLC Companion" in the Output panel).
 * Users can change verbosity via "Developer: Set Log Level..." without noisy console output.
 */
let channel: vscode.LogOutputChannel | undefined;

function getChannel(): vscode.LogOutputChannel {
  if (!channel) {
    channel = vscode.window.createOutputChannel("AIDLC Companion", { log: true });
  }
  return channel;
}

export const log = {
  trace: (message: string, ...args: unknown[]) => getChannel().trace(message, ...args),
  debug: (message: string, ...args: unknown[]) => getChannel().debug(message, ...args),
  info: (message: string, ...args: unknown[]) => getChannel().info(message, ...args),
  warn: (message: string, ...args: unknown[]) => getChannel().warn(message, ...args),
  error: (message: string | Error, ...args: unknown[]) => getChannel().error(message, ...args),
  show: () => getChannel().show(true),
};

export function disposeLogger(): void {
  channel?.dispose();
  channel = undefined;
}

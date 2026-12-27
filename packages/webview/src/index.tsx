import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { provideVSCodeDesignSystem, vsCodeButton } from "@vscode/webview-ui-toolkit";

// Register VS Code UI Toolkit components
provideVSCodeDesignSystem().register(vsCodeButton());

const rootElement = document.getElementById("root");
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

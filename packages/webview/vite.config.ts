import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@aidlc/shared": path.resolve(__dirname, "../shared/src/index.ts"),
    },
  },
  build: {
    // Emit directly inside the extension package so the assets ship in the VSIX.
    outDir: path.resolve(__dirname, "../extension/webview-dist"),
    emptyOutDir: true,
    // No modulepreload <link> injection: the extension generates its own HTML and CSP.
    modulePreload: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: path.resolve(__dirname, "index.html"),
      output: {
        // Mermaid and its diagram types are split into lazily-loaded chunks.
        entryFileNames: "assets/index.js",
        chunkFileNames: "assets/chunks/[name]-[hash].js",
        assetFileNames: "assets/[name].[ext]",
      },
      onwarn(warning, warn) {
        // Suppress harmless @__PURE__ annotations warning from bundled libraries like zod
        if (warning.code === "INVALID_ANNOTATION") {
          return;
        }
        warn(warning);
      },
    },
  },
});

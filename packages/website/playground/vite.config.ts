import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import { runtimeConfig } from "./vite-plugins.ts";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(
  mergeConfig(runtimeConfig(), {
    build: {
      rollupOptions: { input: { index: resolve("index.html"), runtime: resolve("runtime.html") } },
    },
    optimizeDeps: {
      include: [
        "monaco-editor/editor/editor.api",
        "monaco-editor/languages/definitions/typescript/register",
        "monaco-editor/languages/definitions/html/register",
      ],
    },
  }),
);

import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { runtimeConfig } from "@blazetrails/browser-runtime/vite";
import { declarationFiles } from "./scripts/declarations.ts";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const TYPE_CHECK_URL = "\0trails-type-check-url";

/**
 * The type checker's URL as a chunk of the main graph, which the worker
 * imports: a worker bundle shares no chunks, so this way TypeScript and the
 * `.tse` virtualizer are the runtime's own, downloaded once.
 */
function trailsTypeCheckUrl(): Plugin {
  let build = false;
  return {
    name: "trails-type-check-url",
    configResolved(config) {
      build = config.command === "build";
    },
    resolveId: (id) => (id === "virtual:trails-type-check-url" ? TYPE_CHECK_URL : null),
    load(id) {
      if (id !== TYPE_CHECK_URL) return null;
      const path = resolve("src/host/type-check.ts");
      if (!build) return `export default ${JSON.stringify(`/@fs${path}`)};`;
      const ref = this.emitFile({ type: "chunk", id: path, preserveSignature: "strict" });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
  };
}

const DECLARATIONS = "\0trails-declarations";

function trailsDeclarations(): Plugin {
  return {
    name: "trails-declarations",
    resolveId: (id) => (id === "virtual:trails-declarations" ? DECLARATIONS : null),
    load: async (id) =>
      id === DECLARATIONS ? `export default ${JSON.stringify(await declarationFiles())};` : null,
  };
}

export default defineConfig(
  mergeConfig(runtimeConfig("@blazetrails/browser-runtime > "), {
    plugins: [trailsTypeCheckUrl(), trailsDeclarations()],
    worker: { plugins: () => [trailsDeclarations()] },
    build: {
      rollupOptions: {
        input: { index: resolve("index.html"), runtime: resolve("runtime.html") },
        output: {
          chunkFileNames: (chunk: { moduleIds: string[] }) =>
            chunk.moduleIds.some((id) => id.includes("/monaco-editor/"))
              ? "assets/editor-[name]-[hash].js"
              : "assets/[name]-[hash].js",
        },
      },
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

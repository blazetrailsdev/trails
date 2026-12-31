import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { runtimeConfig } from "@blazetrails/browser-runtime/vite";
import { starterDeclarations } from "./scripts/declarations.ts";
import { macroModules } from "./scripts/model-macros.ts";
import { STARTERS, starterAssets, starterImages } from "./scripts/images.ts";
import { EXAMPLES } from "./src/host/examples.ts";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const TYPE_CHECK_URLS: Record<string, string> = {
  "virtual:trails-type-check-url": "src/host/type-check.ts",
  "virtual:trails-virtualizer-url": "src/host/model-types/virtualizer.ts",
};

/**
 * The type checker's URL as a chunk of the main graph, which the worker
 * imports: a worker bundle shares no chunks, so this way TypeScript and the
 * `.tse` virtualizer are the runtime's own, downloaded once. The model
 * virtualizer is imported by URL too: Vite wraps a literal `import()` in a
 * preload helper whose error path reads `window`, which a worker has not got.
 */
function trailsTypeCheckUrl(): Plugin {
  let build = false;
  return {
    name: "trails-type-check-url",
    configResolved(config) {
      build = config.command === "build";
    },
    resolveId: (id) => (Object.hasOwn(TYPE_CHECK_URLS, id) ? `\0${id}` : null),
    load(id) {
      const source = TYPE_CHECK_URLS[id.slice(1)];
      if (!id.startsWith("\0") || !source) return null;
      const path = resolve(source);
      if (!build) return `export default ${JSON.stringify(`/@fs${path}`)};`;
      const ref = this.emitFile({ type: "chunk", id: path, preserveSignature: "strict" });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
  };
}

const DECLARATIONS = "\0trails-declarations";

/**
 * Modules only the editor loads, emitted as `assets/editor-*` so a phone, which
 * shows no editor, neither loads nor precaches them: Monaco, and the type
 * checker with the model virtualizer it runs.
 */
const EDITOR_ONLY = [
  DECLARATIONS,
  "/monaco-editor/",
  "/src/host/type-check.ts",
  "/src/host/type-check.worker.ts",
  "/activerecord-cli/",
  "/dist/model-macros.js",
  "/trails/model-macros.mjs",
];

const STARTER_SOURCES: [string, string][] = [
  ...Object.keys(STARTERS).map((id): [string, string] => [`trails-starters/${id}`, id]),
  ["/examples/browser-sqlite/", "blog"],
  ["/playground/templates/bookshelf/", "bookshelf"],
  ["/playground/templates/new/", "new"],
  ["/examples/chat/", "chat"],
  ["/wasm-vips/lib/", "chat"],
  ["/examples/devise-gallery/", "devise"],
];

function editorOnlyFileName(chunk: { moduleIds: string[] }): string {
  const starter = STARTER_SOURCES.find(([dir]) =>
    chunk.moduleIds.every((id) => id.includes(dir)),
  )?.[1];
  const declared = Object.keys(STARTERS).find((id) =>
    chunk.moduleIds.includes(`${DECLARATIONS}/${id}`),
  );
  if (declared) return `assets/editor-${declared}-[hash].js`;
  if (starter && chunk.moduleIds.length) return `assets/starter-${starter}-[name]-[hash].js`;
  return chunk.moduleIds.some((id) => EDITOR_ONLY.some((dir) => id.includes(dir)))
    ? "assets/editor-[name]-[hash].js"
    : "assets/[name]-[hash].js";
}

function chatAssetFileName({ originalFileNames }: { originalFileNames: string[] }): string {
  return originalFileNames.some((name) => name.includes("/wasm-vips/lib/"))
    ? "assets/starter-chat-[name]-[hash][extname]"
    : "assets/[name]-[hash][extname]";
}

let declarations: ReturnType<typeof starterDeclarations> | null = null;

function trailsDeclarations(): Plugin {
  const virtual = "virtual:trails-declarations";
  return {
    name: "trails-declarations",
    resolveId: (id) =>
      id === virtual || id.startsWith(`${virtual}/`)
        ? DECLARATIONS + id.slice(virtual.length)
        : null,
    async load(id) {
      if (id !== DECLARATIONS && !id.startsWith(`${DECLARATIONS}/`)) return null;
      const { shared, own } = await (declarations ??= starterDeclarations());
      const starter = id.slice(DECLARATIONS.length + 1);
      const files = `export default ${JSON.stringify(starter ? own[starter] : shared)};`;
      const loads = Object.keys(own).map((name) => `${name}: () => import("${virtual}/${name}")`);
      return {
        code: starter ? files : `${files}\nexport const starters = {${loads.join(", ")}};`,
        map: { mappings: "" },
      };
    },
  };
}

/** The URL of each package's class macro registrations, so the checker loads only those its app uses. */
function trailsModelMacros(): Plugin {
  const id = "virtual:trails-model-macros";
  let build = false;
  return {
    name: "trails-model-macros",
    configResolved(config) {
      build = config.command === "build";
    },
    resolveId: (source) => (source === id ? `\0${id}` : null),
    async load(source) {
      if (source !== `\0${id}`) return null;
      const urls = Object.entries(await macroModules()).map(([name, path]) => {
        const url = build
          ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: "chunk", id: path, preserveSignature: "strict" })}`
          : JSON.stringify(`/@fs${path}`);
        return `${JSON.stringify(name)}: ${url}`;
      });
      return `export default { ${urls.join(", ")} };`;
    },
  };
}

/** The starter app images (RFC 0270), emitted as `images/<name>.sqlite`. */
function trailsStarterImages(): Plugin {
  return {
    name: "trails-starter-images",
    async buildStart() {
      if (this.meta.watchMode) return;
      await starterAssets();
    },
    async generateBundle() {
      for (const [fileName, source] of Object.entries(await starterImages())) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
    configureServer(server) {
      const images = new Map<string, Promise<Record<string, Uint8Array>>>();
      server.watcher.on("change", () => images.clear());
      server.middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? "/", "http://localhost").pathname;
        const fileName = path.slice(server.config.base.length);
        if (!/^images\/\w+\.sqlite$/.test(fileName)) return next();
        const name = fileName.slice("images/".length, -".sqlite".length);
        if (!images.has(name)) images.set(name, starterImages([name]));
        images.get(name)!.then(
          (built) => {
            const bytes = built[fileName];
            if (!bytes) return next();
            response.setHeader("content-type", "application/vnd.sqlite3");
            response.end(bytes);
          },
          (e: unknown) => {
            images.delete(name);
            next(e);
          },
        );
      });
    },
  };
}

function trailsWorkerEnvEmbedderPolicy(): Plugin {
  return {
    name: "trails-worker-env-embedder-policy",
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        if (/\/vite\/dist\/client\/env\.mjs(\?|$)/.test(request.url ?? "")) {
          response.setHeader("cross-origin-embedder-policy", "require-corp");
        }
        next();
      });
    },
  };
}

const starterApps = Object.fromEntries(
  Object.entries(STARTERS).map(([id, [root]]) => [
    id,
    { root, lazy: EXAMPLES[id].precache === false },
  ]),
);

export default defineConfig(
  mergeConfig(runtimeConfig("@blazetrails/browser-runtime > ", starterApps), {
    plugins: [
      trailsTypeCheckUrl(),
      trailsDeclarations(),
      trailsModelMacros(),
      trailsStarterImages(),
      trailsWorkerEnvEmbedderPolicy(),
    ],
    resolve: {
      alias: {
        "typescript/ast": resolve("src/host/model-types/ast.ts"),
        "typescript/sync": resolve("src/host/model-types/sync.ts"),
      },
    },
    worker: {
      plugins: () => [trailsDeclarations()],
      rollupOptions: {
        output: {
          entryFileNames: (chunk: { moduleIds: string[] }) => editorOnlyFileName(chunk),
          chunkFileNames: (chunk: { moduleIds: string[] }) => editorOnlyFileName(chunk),
          assetFileNames: chatAssetFileName,
        },
      },
    },
    build: {
      modulePreload: {
        resolveDependencies: (_file: string, deps: string[], { hostId }: { hostId: string }) =>
          hostId.includes("type-check") ? [] : deps,
      },
      rollupOptions: {
        input: {
          index: resolve("index.html"),
          runtime: resolve("runtime.html"),
          share: resolve("share.html"),
        },
        output: {
          chunkFileNames: (chunk: { moduleIds: string[] }) => editorOnlyFileName(chunk),
          assetFileNames: chatAssetFileName,
        },
      },
    },
    server: { watch: { ignored: ["**/.trails-image-*/**"] } },
    optimizeDeps: {
      include: [
        "monaco-editor/editor/editor.api",
        "monaco-editor/languages/definitions/typescript/register",
        "monaco-editor/languages/definitions/html/register",
        "@blazetrails/trailties > @blazetrails/bcrypt > bcryptjs",
        ...["client-s3", "lib-storage", "s3-request-presigner"].map(
          (name) => `@blazetrails/trailties > @blazetrails/activestorage > @aws-sdk/${name}`,
        ),
      ],
    },
  }),
);

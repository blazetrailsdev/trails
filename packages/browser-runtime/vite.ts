import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin, UserConfig } from "vite";
import { FRAMEWORK_ROOT, PACKAGE_NAMES, SEAT_FRAMEWORK_DIR } from "./lib/package-names.ts";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const STUB_PREFIX = "\0node-stub:";

function nodeBuiltinStubs(): Plugin {
  const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));
  return {
    name: "node-builtin-stubs",
    enforce: "pre",
    resolveId(id) {
      if (id === "node:module" || id === "module") return resolve("lib/shims/node-module.ts");
      if (id === "buffer") return null;
      if (builtins.has(id)) return STUB_PREFIX + id.replace(/^node:/, "");
      return null;
    },
    async load(id) {
      if (!id.startsWith(STUB_PREFIX)) return null;
      const name = id.slice(STUB_PREFIX.length);
      const real = (await import(`node:${name}`)) as Record<string, unknown>;
      const names = Object.keys(real).filter(
        (k) => k !== "default" && /^[A-Za-z_$][\w$]*$/.test(k),
      );
      return [
        `const stub = (path) => new Proxy(function () {}, {`,
        `  get: (_t, key) => (key === Symbol.toPrimitive ? () => path : typeof key === "symbol" ? undefined : stub(path + "." + key)),`,
        `  apply: () => { throw new Error(path + " is not available in the browser"); },`,
        `  construct: () => { throw new Error(path + " is not available in the browser"); },`,
        `});`,
        ...names.map((n) => `export const ${n} = stub(${JSON.stringify(`${name}.${n}`)});`),
        `export default stub(${JSON.stringify(name)});`,
      ].join("\n");
    },
  };
}

const SERVER_ONLY =
  /\/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(?:websocket-driver|ioredis|pg)\//;
const NO_SERVER_ADAPTER = "\0tab-action-cable-server-adapter";

function tabActionCable(): Plugin {
  const tab: Record<string, string> = {
    "client-socket": resolve("lib/actioncable/client-socket.ts"),
    "web-socket": resolve("lib/actioncable/web-socket.ts"),
  };
  return {
    name: "tab-action-cable",
    enforce: "pre",
    resolveId(id, importer) {
      if (!importer || !/\/actioncable\/(?:dist|lib)\//.test(importer)) return null;
      if (/^\.\.\/subscription-adapter\/(?:redis|postgresql)\.js$/.test(id))
        return NO_SERVER_ADAPTER;
      const match = /^\.\/(?:connection\/)?(client-socket|web-socket)\.js$/.exec(id);
      return match ? tab[match[1]] : null;
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        const found = chunk.moduleIds.find((id) => SERVER_ONLY.test(id));
        if (found) this.error(`${chunk.fileName} bundles ${found}, which needs a server`);
      }
    },
    load(id) {
      return id === NO_SERVER_ADAPTER
        ? `throw new Error("a playground tab runs Action Cable on the async adapter; redis and postgresql need a server");`
        : null;
    },
  };
}

const PACKAGE_URLS = "\0trails-package-urls";

function trailsPackageUrls(): Plugin {
  let build = false;
  return {
    name: "trails-package-urls",
    configResolved(config) {
      build = config.command === "build";
    },
    resolveId: (id) => (id === "virtual:trails-package-urls" ? PACKAGE_URLS : null),
    async load(id) {
      if (id !== PACKAGE_URLS) return null;
      const importer = resolve("lib/modules.ts");
      const entries: Record<string, string> = {};
      for (const name of PACKAGE_NAMES) {
        const resolved = await this.resolve(name, importer);
        if (!resolved) continue;
        if (!build) {
          entries[name] = JSON.stringify(`/@fs${resolved.id}`);
          continue;
        }
        const ref = this.emitFile({ type: "chunk", id: resolved.id, preserveSignature: "strict" });
        entries[name] = `import.meta.ROLLUP_FILE_URL_${ref}`;
      }
      const body = Object.entries(entries).map(([k, v]) => `${JSON.stringify(k)}: ${v}`);
      return `export default {${body.join(", ")}};`;
    },
  };
}

function importMetaPaths(): Plugin {
  return {
    name: "import-meta-paths",
    transform(code, id) {
      const match = /\/packages\/([^/]+)\/(dist\/[^?]*)/.exec(id);
      if (!match || !/\bimport\.meta\.(dirname|filename)\b/.test(code)) return null;
      const filename = `${FRAMEWORK_ROOT}/${match[1]}/${match[2]}`;
      const dirname = filename.slice(0, filename.lastIndexOf("/"));
      return code.replace(
        /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\$])*`)|\bimport\.meta\.(dirname|filename)\b/g,
        (whole, literal: string | undefined, prop: string) =>
          literal !== undefined
            ? whole
            : prop === "dirname"
              ? `${SEAT_FRAMEWORK_DIR}(${JSON.stringify(dirname)})`
              : JSON.stringify(filename),
      );
    },
  };
}

function offlinePrecache(): Plugin {
  let outDir = "";
  return {
    name: "offline-precache",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async writeBundle() {
      const files = (await readdir(outDir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => relative(outDir, join(entry.parentPath, entry.name)).split("\\").join("/"))
        .filter((file) => file !== "sw.js")
        .sort();
      const hash = createHash("sha256");
      for (const file of files) hash.update(file).update(await readFile(join(outDir, file)));
      const sw = join(outDir, "sw.js");
      const precache = JSON.stringify({ version: hash.digest("hex").slice(0, 16), files });
      await writeFile(
        sw,
        (await readFile(sw, "utf8")).replace("self.__PRECACHE__", () => precache),
      );
    },
  };
}

const ASSETS = ["sw.js", "expo-sqlite.js"];

function runtimeAssets(): Plugin {
  let base = "/";
  return {
    name: "trails-runtime-assets",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = ASSETS.find((a) => req.url?.split("?")[0] === `${base}${a}`);
        if (!name) return next();
        readFile(resolve(`public/${name}`)).then((source) => {
          res.setHeader("content-type", "text/javascript; charset=utf-8");
          res.end(source);
        }, next);
      });
    },
    async generateBundle() {
      for (const name of ASSETS) {
        this.emitFile({
          type: "asset",
          fileName: name,
          source: await readFile(resolve(`public/${name}`)),
        });
      }
    },
  };
}

export function runtimeConfig(from = ""): UserConfig {
  return {
    plugins: [
      nodeBuiltinStubs(),
      tabActionCable(),
      trailsPackageUrls(),
      runtimeAssets(),
      importMetaPaths(),
      offlinePrecache(),
    ],
    worker: { format: "es" },
    resolve: {
      alias: [
        { find: /^node:buffer$/, replacement: "buffer" },
        {
          find: /^nodemailer\/lib\/smtp-connection\/index\.js$/,
          replacement: resolve("lib/shims/smtp-connection.ts"),
        },
      ],
    },
    esbuild: { keepNames: true },
    build: { target: "esnext", rollupOptions: { preserveEntrySignatures: "strict" } },
    optimizeDeps: {
      include: [
        "sql.js",
        "path-browserify",
        "@js-temporal/polyfill",
        "yaml",
        "buffer",
        "@rails/actioncable/src",
        "@hotwired/turbo-rails",
      ].map((name) => `${from}${name}`),
      exclude: [`${from}@sqlite.org/sqlite-wasm`],
      esbuildOptions: { keepNames: true, target: "esnext" },
    },
  };
}

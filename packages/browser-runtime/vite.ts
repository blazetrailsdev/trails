import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst, type Plugin, type UserConfig } from "vite";
import {
  CHAT_PACKAGE_NAMES,
  FRAMEWORK_ROOT,
  PACKAGE_NAMES,
  SEAT_FRAMEWORK_DIR,
} from "./lib/package-names.ts";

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
  return {
    name: "tab-action-cable",
    enforce: "pre",
    resolveId(id, importer) {
      if (!importer || !/\/actioncable\/(?:dist|lib)\//.test(importer)) return null;
      if (/^\.\.\/subscription-adapter\/(?:redis|postgresql)\.js$/.test(id))
        return NO_SERVER_ADAPTER;
      return id === "websocket-driver" ? resolve("lib/websocket-driver.ts") : null;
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

const TAB_UNAVAILABLE_PREFIX = "\0tab-unavailable:";

const TAB_UNAVAILABLE: Record<string, [message: string, exports: string[]]> = {
  "@google-cloud/storage": [
    "@google-cloud/storage needs Node, and the playground runs in a browser tab",
    ["GaxiosError", "Storage"],
  ],
};

function tabUnavailable(): Plugin {
  return {
    name: "tab-unavailable",
    enforce: "pre",
    resolveId: (id) => (Object.hasOwn(TAB_UNAVAILABLE, id) ? TAB_UNAVAILABLE_PREFIX + id : null),
    load(id) {
      if (!id.startsWith(TAB_UNAVAILABLE_PREFIX)) return null;
      const [message, names] = TAB_UNAVAILABLE[id.slice(TAB_UNAVAILABLE_PREFIX.length)];
      return [
        `throw Object.assign(new Error(${JSON.stringify(message)}), { code: "ERR_MODULE_NOT_FOUND" });`,
        "export default undefined;",
        ...names.map((name) => `export const ${name} = undefined;`),
      ].join("\n");
    },
  };
}

function tabVips(): Plugin {
  const shim = resolve("lib/shims/wasm-vips.ts");
  return {
    name: "tab-vips",
    enforce: "pre",
    resolveId(id, importer) {
      if (!/^wasm-vips(\/|$)/.test(id)) return null;
      if (importer?.split("?")[0] !== shim) return id === "wasm-vips" ? shim : null;
      return this.resolve(id, resolve("../image-processing/lib/vips.ts"), { skipSelf: true });
    },
  };
}

const PACKAGE_URLS = "\0trails-package-urls";

function trailsPackageUrls(chatOnly: Set<string>): Plugin {
  let build = false;
  const chatRefs: string[] = [];
  return {
    name: "trails-package-urls",
    configResolved(config) {
      build = config.command === "build";
    },
    resolveId: (id) => (id === "virtual:trails-package-urls" ? PACKAGE_URLS : null),
    async load(id) {
      if (id !== PACKAGE_URLS) return null;
      const runtime = resolve("lib/modules.ts");
      const chat = resolve("../../examples/chat/config/application.ts");
      const names: [string, string][] = [
        ...PACKAGE_NAMES.map((name): [string, string] => [name, runtime]),
        ...CHAT_PACKAGE_NAMES.filter((name) => !PACKAGE_NAMES.some((n) => n === name)).map(
          (name): [string, string] => [name, chat],
        ),
      ];
      const entries: Record<string, string> = {};
      for (const [name, importer] of names) {
        const resolved = await this.resolve(name, importer);
        if (!resolved) {
          if (importer === chat)
            this.error(`examples/chat imports ${name}, which does not resolve`);
          continue;
        }
        if (!build) {
          entries[name] = JSON.stringify(`/@fs${resolved.id}`);
          continue;
        }
        const ref = this.emitFile({ type: "chunk", id: resolved.id, preserveSignature: "strict" });
        if (importer === chat) chatRefs.push(ref);
        entries[name] = `import.meta.ROLLUP_FILE_URL_${ref}`;
      }
      const body = Object.entries(entries).map(([k, v]) => `${JSON.stringify(k)}: ${v}`);
      return `export default {${body.join(", ")}};`;
    },
    generateBundle(_options, bundle) {
      const chatEntries = new Set(chatRefs.map((ref) => this.getFileName(ref)));
      const reach = (roots: string[], skip: Set<string>) => {
        const seen = new Set<string>();
        const queue = [...roots];
        while (queue.length) {
          const file = queue.pop()!;
          if (seen.has(file)) continue;
          seen.add(file);
          const output = bundle[file];
          if (output?.type !== "chunk") continue;
          for (const next of [...output.imports, ...output.dynamicImports]) queue.push(next);
          for (const next of Object.keys(bundle))
            if (!skip.has(next) && output.code.includes(basename(next))) queue.push(next);
        }
        return seen;
      };
      const roots = Object.values(bundle).filter(
        (o) => o.type === "chunk" && o.isEntry && !chatEntries.has(o.fileName),
      );
      const shared = reach(
        roots.map((o) => o.fileName),
        chatEntries,
      );
      for (const file of reach([...chatEntries], new Set())) {
        if (!shared.has(file)) chatOnly.add(file);
      }
    },
  };
}

type AstNode = { type: string; start: number; end: number; [key: string]: unknown };

function importMetaUses(node: unknown, uses: AstNode[]): AstNode[] {
  if (Array.isArray(node)) {
    for (const child of node) importMetaUses(child, uses);
  } else if (node && typeof node === "object" && typeof (node as AstNode).type === "string") {
    const n = node as AstNode;
    const object = n.object as AstNode | undefined;
    const property = n.property as { name?: string } | undefined;
    if (
      n.type === "MemberExpression" &&
      !n.computed &&
      object?.type === "MetaProperty" &&
      (object.meta as { name?: string } | undefined)?.name === "import" &&
      (property?.name === "dirname" || property?.name === "filename")
    ) {
      uses.push(n);
    } else {
      for (const key in n) if (key !== "type") importMetaUses(n[key], uses);
    }
  }
  return uses;
}

export function importMetaPaths(): Plugin {
  return {
    name: "import-meta-paths",
    transform(code, id) {
      const match = /\/packages\/([^/]+)\/(dist\/[^?]*)/.exec(id);
      if (!match || !/\bimport\.meta\.(dirname|filename)\b/.test(code)) return null;
      const filename = `${FRAMEWORK_ROOT}/${match[1]}/${match[2]}`;
      const dirname = filename.slice(0, filename.lastIndexOf("/"));
      let out = code;
      for (const use of importMetaUses(parseAst(code), []).sort((a, b) => b.start - a.start)) {
        const replacement =
          (use.property as { name: string }).name === "dirname"
            ? `${SEAT_FRAMEWORK_DIR}(${JSON.stringify(dirname)})`
            : JSON.stringify(filename);
        out = out.slice(0, use.start) + replacement + out.slice(use.end);
      }
      return out;
    },
  };
}

function offlinePrecache(chatOnly: Set<string>): Plugin {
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
        .filter((file) => file !== "sw.js" && !chatOnly.has(file))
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
  const chatOnly = new Set<string>();
  return {
    plugins: [
      {
        name: "runtime-process-env",
        config: (_, { command }) =>
          command === "build"
            ? { define: { "globalThis.process.env": "globalThis.process.env" } }
            : null,
      },
      nodeBuiltinStubs(),
      tabActionCable(),
      tabUnavailable(),
      tabVips(),
      trailsPackageUrls(chatOnly),
      runtimeAssets(),
      importMetaPaths(),
      offlinePrecache(chatOnly),
    ],
    worker: { format: "es", rolldownOptions: { output: { keepNames: true } } },
    resolve: {
      alias: [
        { find: /^node:buffer$/, replacement: "buffer" },
        {
          find: /^nodemailer\/lib\/smtp-connection\/index\.js$/,
          replacement: resolve("lib/shims/smtp-connection.ts"),
        },
      ],
    },
    build: {
      target: "esnext",
      rolldownOptions: { preserveEntrySignatures: "strict", output: { keepNames: true } },
    },
    optimizeDeps: {
      include: [
        "path-browserify",
        "@js-temporal/polyfill",
        "yaml",
        "buffer",
        "@rails/actioncable/src",
        "@hotwired/turbo-rails",
      ].map((name) => `${from}${name}`),
      exclude: [`${from}@sqlite.org/sqlite-wasm`, "wasm-vips"],
      rolldownOptions: { output: { keepNames: true }, transform: { target: "esnext" } },
    },
  };
}

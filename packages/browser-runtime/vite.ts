import { createHash } from "node:crypto";
import { glob, readdir, readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst, type Plugin, type UserConfig } from "vite";
import {
  FRAMEWORK_ROOT,
  PACKAGE_NAMES,
  PREVIEW_MODULES,
  SEAT_FRAMEWORK_DIR,
  SEAT_FRAMEWORK_FILE,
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
      if (id === "node:dns/promises") return resolve("lib/shims/dns-promises.ts");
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
  /\/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(?:websocket-driver|pg)\/|\/packages\/redis(?:-client)?\//;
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

const STARTERS = "\0trails-starters";
const VIRTUAL_STARTERS = "virtual:trails-starters";
const SEATED_CHUNKS = "%SEATED_CHUNKS%";
const SEATED_CHUNKS_USE = new RegExp(`(["'\`])${SEATED_CHUNKS}\\1`);

export type StarterApp = { root: string; lazy?: boolean };

const ENGINE_FILES = [
  "dist/{app,config,rails}/**/*.js",
  "dist/**/locales/**/*.js",
  "dist/templates/*.tse{,.js}",
  "app/views/**/*.tse",
];

export async function engineFiles(root: string): Promise<{ modules: string[]; views: string[] }> {
  const files = new Set<string>();
  for await (const file of glob(ENGINE_FILES, { cwd: root })) files.add(file);
  const sorted = [...files].map((file) => file.split("\\").join("/")).sort();
  return {
    modules: sorted.filter((file) => file.endsWith(".js")),
    views: sorted.filter((file) => file.endsWith(".tse")),
  };
}

export function leftOut(
  files: Iterable<string>,
  reached: Map<string, Set<string>>,
  lazy: Set<string>,
  own: Map<string, string>,
): Set<string> {
  const out = new Set<string>();
  if (reached.size < 2) return out;
  for (const file of files) {
    const by = [...reached].filter(([, seen]) => seen.has(file)).map(([id]) => id);
    if (by.length && (by.length === 1 || by.every((id) => lazy.has(id)))) out.add(file);
  }
  for (const [id, file] of own) if (!lazy.has(id)) out.delete(file);
  return out;
}

function trailsStarters(
  starters: Record<string, StarterApp>,
  unshared: Set<string>,
  seated: Map<string, Map<string, string>>,
): Plugin {
  let build = false;
  let baseUrl = "/";
  const refs = new Map<string, string>();
  const starterModule = (id: string) => `${STARTERS}/${id}`;
  return {
    name: "trails-starters",
    configResolved(config) {
      build = config.command === "build";
      baseUrl = config.base;
    },
    resolveId: (id) =>
      id === VIRTUAL_STARTERS || id.startsWith(`${VIRTUAL_STARTERS}/`)
        ? STARTERS + id.slice(VIRTUAL_STARTERS.length)
        : null,
    async load(id) {
      if (id === STARTERS) {
        const loads = Object.keys(starters).map(
          (name) => `${JSON.stringify(name)}: () => import("${VIRTUAL_STARTERS}/${name}")`,
        );
        return `export default {${loads.join(", ")}};`;
      }
      if (!id.startsWith(`${STARTERS}/`)) return null;
      const name = id.slice(STARTERS.length + 1);
      const { root } = starters[name];
      const urlOf = (file: string) => {
        if (!build) return JSON.stringify(`/@fs${file}`);
        const ref =
          refs.get(file) ?? this.emitFile({ type: "chunk", id: file, preserveSignature: "strict" });
        refs.set(file, ref);
        return `import.meta.ROLLUP_FILE_URL_${ref}`;
      };
      const packages: Record<string, string> = {};
      const engines = new Map<string, string>();
      for (const spec of [...PACKAGE_NAMES[name], ...PREVIEW_MODULES]) {
        const own = !PREVIEW_MODULES.some((module) => module === spec);
        const importer = own ? join(root, "config/application.ts") : resolve("lib/main.ts");
        const resolved = await this.resolve(spec, importer);
        if (!resolved) this.error(`the ${name} starter lists ${spec}, which ${root} does not have`);
        packages[spec] = urlOf(resolved.id);
        const [, dir, pkg] = /^(.*\/packages\/([^/]+))\/dist\//.exec(resolved.id) ?? [];
        if (pkg) engines.set(pkg, dir);
      }
      const modules: Record<string, string> = {};
      const held = new Map<string, string>();
      seated.set(name, held);
      const views: Record<string, string> = {};
      for (const [pkg, dir] of engines) {
        const files = await engineFiles(dir);
        for (const file of files.modules) {
          const path = `${FRAMEWORK_ROOT}/${pkg}/${file}`;
          modules[path] = urlOf(`${dir}/${file}`);
          if (!/\/locales\//.test(file)) held.set(`${dir}/${file}`, path);
        }
        for (const file of files.views) {
          this.addWatchFile(`${dir}/${file}`);
          const source = await readFile(`${dir}/${file}`, "utf8");
          views[`${FRAMEWORK_ROOT}/${pkg}/${file}`] = JSON.stringify(source);
        }
      }
      const object = (entries: Record<string, string>) =>
        `{${Object.entries(entries).map(([key, value]) => `${JSON.stringify(key)}: ${value}`)}}`;
      return [
        `export const packages = ${object(packages)};`,
        `export const modules = ${object(modules)};`,
        `export const views = ${object(views)};`,
        `export const chunks = ${build ? `"${SEATED_CHUNKS}"` : "{}"};`,
      ].join("\n");
    },
    generateBundle(_options, bundle) {
      const chunkOf = (id: string) =>
        Object.values(bundle).find((o) => o.type === "chunk" && o.moduleIds.includes(id))?.fileName;
      const starterChunks = new Map(
        Object.keys(starters).map((name) => [name, chunkOf(starterModule(name))!]),
      );
      const byName = new Map(Object.keys(bundle).map((file) => [file.split("/").at(-1)!, file]));
      const reach = (roots: string[], stops: Set<string>) => {
        const seen = new Set<string>();
        const queue = [...roots];
        while (queue.length) {
          const file = queue.pop()!;
          if (seen.has(file) || stops.has(file)) continue;
          seen.add(file);
          const output = bundle[file];
          if (output?.type !== "chunk") continue;
          queue.push(...output.imports, ...output.dynamicImports);
          for (const [name] of output.code.matchAll(/[\w.-]+\.\w+/g)) {
            if (byName.has(name)) queue.push(byName.get(name)!);
          }
        }
        return seen;
      };
      const emitted = new Set([...refs.values()].map((ref) => this.getFileName(ref)));
      const roots = Object.values(bundle)
        .filter((o) => o.type === "chunk" && o.isEntry && !emitted.has(o.fileName))
        .map((o) => o.fileName);
      const base = reach(roots, new Set(starterChunks.values()));
      const reached = new Map(
        [...starterChunks].map(([name, chunk]) => [name, reach([chunk], base)]),
      );
      const lazy = new Set(Object.keys(starters).filter((name) => starters[name].lazy));
      for (const file of leftOut(Object.keys(bundle), reached, lazy, starterChunks))
        unshared.add(file);
      for (const [name, files] of seated) {
        const output = bundle[starterChunks.get(name)!];
        if (output.type !== "chunk") continue;
        const chunks: Record<string, string> = {};
        for (const [file, path] of files) {
          const chunk = chunkOf(file);
          if (chunk === undefined) continue;
          const holder = bundle[chunk];
          if (holder.type === "chunk" && holder.moduleIds.length > 1)
            this.error(`${chunk} holds ${file} and other modules, which a reload would run again`);
          if (chunk !== this.getFileName(refs.get(file)!)) chunks[path] = baseUrl + chunk;
        }
        output.code = output.code.replace(SEATED_CHUNKS_USE, () => JSON.stringify(chunks));
      }
    },
  };
}

type AstNode = { type: string; start: number; end: number; [key: string]: unknown };

const isRegisteredUrl = (node: AstNode, callee: AstNode | undefined) =>
  node.type === "MemberExpression" &&
  (node.object as AstNode).type === "MetaProperty" &&
  (node.property as { name?: string }).name === "url" &&
  callee?.type === "MemberExpression" &&
  (callee.property as { name?: string }).name === "register";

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
      if (n.type === "CallExpression") {
        const callee = n.callee as AstNode;
        uses.push(...(n.arguments as AstNode[]).filter((arg) => isRegisteredUrl(arg, callee)));
      }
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
      if (!match || !/\bimport\.meta\.(dirname|filename|url)\b/.test(code)) return null;
      const filename = `${FRAMEWORK_ROOT}/${match[1]}/${match[2]}`;
      const dirname = filename.slice(0, filename.lastIndexOf("/"));
      let out = code;
      for (const use of importMetaUses(parseAst(code), []).sort((a, b) => b.start - a.start)) {
        const seated = `${SEAT_FRAMEWORK_DIR}(${JSON.stringify(dirname)})`;
        const { name } = use.property as { name: string };
        const replacement =
          name === "dirname"
            ? seated
            : name === "url"
              ? `"file://" + ${seated} + ${JSON.stringify(filename.slice(dirname.length))}`
              : JSON.stringify(filename);
        out = out.slice(0, use.start) + replacement + out.slice(use.end);
      }
      return out;
    },
  };
}

const MIME_DATABASES = ["ext_mime.db", "content_type_mime.db"];

function tabMiniMime(): Plugin {
  const dist = `${FRAMEWORK_ROOT}/mini-mime/dist`;
  return {
    name: "tab-mini-mime",
    transform(code, id) {
      if (!/\/packages\/mini-mime\/dist\/mini-mime\.js(\?|$)/.test(id)) return null;
      if (!code.includes("import.meta.url")) this.error(`${id} no longer reads import.meta.url`);
      const seats = MIME_DATABASES.map(
        (name, i) =>
          `import __mime${i} from "./db/${name}?raw";` +
          `${SEAT_FRAMEWORK_FILE}(${JSON.stringify(`${dist}/db/${name}`)}, __mime${i});`,
      );
      const url = JSON.stringify(`file://${dist}/mini-mime.js`);
      return { code: seats.join("") + code.replaceAll("import.meta.url", url), map: null };
    },
  };
}

const CERTIFICATES: Record<string, string> = {
  "tpm-key-attestation/dist/key-attestation.js": "certificates/*/RootCA/*.*",
  "android-key-attestation/dist/android-key-attestation.js": "google-hardware-attestation-root.pem",
};

export function tabCertificates(): Plugin {
  return {
    name: "tab-certificates",
    async transform(code, id) {
      const [file] = id.split("?");
      const module = Object.keys(CERTIFICATES).find((path) => file.endsWith(`/packages/${path}`));
      if (!module) return null;
      if (!code.includes("import.meta.url")) this.error(`${id} no longer reads import.meta.url`);
      const cwd = dirname(file);
      const names: string[] = [];
      for await (const name of glob(CERTIFICATES[module], { cwd })) names.push(name);
      if (names.length === 0) this.error(`${cwd} holds no ${CERTIFICATES[module]}: run pnpm build`);
      const seats = names.sort().map(async (name) => {
        const path = JSON.stringify(`${FRAMEWORK_ROOT}/${dirname(module)}/${name}`);
        const data = JSON.stringify(await readFile(join(cwd, name), "base64"));
        return `${SEAT_FRAMEWORK_FILE}(${path}, Uint8Array.from(atob(${data}), (c) => c.charCodeAt(0)));`;
      });
      const url = JSON.stringify(`file://${FRAMEWORK_ROOT}/${module}`);
      return {
        code: (await Promise.all(seats)).join("") + code.replaceAll("import.meta.url", url),
        map: null,
      };
    },
  };
}

function offlinePrecache(unshared: Set<string>): Plugin {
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
        .filter((file) => file !== "sw.js" && !unshared.has(file))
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

export function runtimeConfig(from: string, starters: Record<string, StarterApp>): UserConfig {
  const unshared = new Set<string>();
  const seated = new Map<string, Map<string, string>>();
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
      trailsStarters(starters, unshared, seated),
      runtimeAssets(),
      importMetaPaths(),
      tabMiniMime(),
      tabCertificates(),
      offlinePrecache(unshared),
    ],
    worker: { format: "es", rolldownOptions: { output: { keepNames: true } } },
    resolve: {
      alias: [
        { find: /^node:buffer$/, replacement: "buffer" },
        {
          find: /^nodemailer\/lib\/smtp-connection\/index\.js$/,
          replacement: resolve("lib/shims/smtp-connection.ts"),
        },
        { find: /^open$/, replacement: resolve("lib/shims/open.ts") },
      ],
    },
    build: {
      target: "esnext",
      rolldownOptions: {
        preserveEntrySignatures: "allow-extension",
        output: {
          keepNames: true,
          codeSplitting: {
            groups: [
              {
                name: (id) => {
                  const path = [...seated.values()].map((files) => files.get(id)).find(Boolean);
                  return path?.slice(FRAMEWORK_ROOT.length + 1, -".js".length).replaceAll("/", "-");
                },
                includeDependenciesRecursively: false,
              },
            ],
          },
        },
      },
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

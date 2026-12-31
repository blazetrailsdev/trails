import {
  createFilter,
  createRunnableDevEnvironment,
  isCSSRequest,
  mergeConfig,
  normalizePath,
  searchForWorkspaceRoot,
  type BuildEnvironmentOptions,
  type Plugin,
  type Rollup,
  type RunnableDevEnvironment,
  type ViteDevServer,
} from "vite";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import type { Engine } from "@blazetrails/trailties/engine";
import { AUTOLOAD_FILE, autoloadPlugin } from "./autoload.js";
import { fileWatcher } from "./hot-updates.js";
import { rackMounter } from "./rack.js";

const ENTRIES = {
  node: "config",
  "cloudflare-worker": "worker/index",
  "serverless-lambda": "serverless/lambda",
};

export type BuildTarget = keyof typeof ENTRIES;

export interface TrailsPluginOptions {
  app?: RackApp | RackMiddleware;
  server?: boolean;
  target?: BuildTarget;
  entry?: string;
}

/** @noRailsEquivalent PERMANENT */
export interface TrailsPluginApi {
  server: boolean;
  app: RackApp | RackMiddleware | undefined;
  load(server: ViteDevServer, path: string): Promise<void>;
  watchViews(server: ViteDevServer): Promise<{ close(): void }>;
}

const FRAMEWORK = "virtual:trails/framework";
const FRAMEWORK_FILE = "/.trails/framework.virtual.js";
const RUNTIME = "@blazetrails/vite-plugin-trails/runtime";
const FILES = "virtual:trails/files";
const TEMPLATES = "virtual:trails/templates";
const FACADE = "virtual:trails/facade:";
const BOOT_FILE = "/.trails/boot.generated.js";
const INSTALL_FILE = "/.trails/autoload/install.generated.js";
const RACKUP_FILE = /^\/config\.[jt]s$/;
const APPLICATION_FILE = /^\/config\/application\.[jt]s$/;
const ENVIRONMENT_FILE = /^\/config\/environment\.[jt]s$/;
const EXTERNAL = "trails-external:";
const EXTERNAL_IMPORT = /(["'])[./]*trails-external:(.+?)\1/g;
const TRAILTIES = "@blazetrails/trailties";
const LIBXML2 = /\/libxml2-wasm\/(?:lib|dist)\/libxml2raw\.mjs$/;
/** @noRailsEquivalent PERMANENT */
const TZINFO = /\/(?:@blazetrails|packages)\/tzinfo\/dist\/index\.js$/;
const LIBXML2_WASM = "./libxml2.wasm";
const LIBXML2_CALLBACKS = ["ii", "iiii", "vii", "viii"];
/** @noRailsEquivalent PERMANENT */
const WASM_VIPS = /\/node_modules\/wasm-vips\//;
const RUNTIME_FILE = getPath().fileURLToPath!(new URL("./runtime.js", import.meta.url).href);
const WORKER_FILE = "/bundle/worker.js";
const WORKER_URL = `file://${WORKER_FILE}`;
const ENGINE_PATHS = [
  "config/initializers",
  "config/locales",
  "config/routes.ts",
  "config/routes",
  "app/helpers",
  "app/views",
];
const SCRIPT = /\.[jt]sx?$/;
const HTML = /\.html$/;
const TEMPLATE_OWNERS = [
  [`${TRAILTIES}/trails`, "."],
  ["@blazetrails/actionpack", "action-dispatch/middleware"],
];
/** @noRailsEquivalent PERMANENT */
const MANIFEST = /^(?:@[^/]+\/)?[^./@][^/]*\/package\.json$/;
const VIPS_FILE = "vips-node.mjs";
const VIEWS = "/app/views/";
const UNWATCHED = ["log", "tmp", "storage", ".trails"];
const VITE_DENY = [".env", ".env.*", "*.{crt,pem}", "**/.git/**"];
const UNSERVED = ["config", "db", "log", "storage", "tmp", ".trails"];

/** @noRailsEquivalent PERMANENT */
async function applicationDir(viteRoot: string): Promise<string | null> {
  const path = getPath();
  for (let dir = path.resolve(viteRoot); ; dir = path.dirname(dir)) {
    for (const ext of ["ts", "js"]) {
      if (await getFs().exists(path.join(dir, "config", `environment.${ext}`))) {
        return dir;
      }
    }
    if (path.dirname(dir) === dir) return null;
  }
}

/** @noRailsEquivalent PERMANENT */
async function applicationRoot(viteRoot: string): Promise<string> {
  const dir = await applicationDir(viteRoot);
  return dir === null ? getPath().resolve(viteRoot) : File.realpathAsync(dir);
}

/** @noRailsEquivalent PERMANENT */
function isEntrypoint(file: string): boolean {
  return isCSSRequest(file) || SCRIPT.test(file);
}

/** @noRailsEquivalent PERMANENT */
interface LoadPathAsset {
  logicalPath: string;
  file: string;
}

/** @noRailsEquivalent PERMANENT */
function loadPaths(json = env.TRAILS_ENGINE_ASSETS): string[] {
  if (json !== undefined) return (JSON.parse(json) as { paths: string[] }).paths;
  return [getPath().join(env.VITE_RUBY_ROOT ?? Dir.pwd(), "app/assets")];
}

/** @noRailsEquivalent PERMANENT */
async function filesIn(base: string, ancestors: string[] = []): Promise<string[]> {
  if (!(await File.isDirectoryAsync(base))) return [];
  const real = await File.realpathAsync(base);
  if (ancestors.includes(real)) return [];
  const files: string[] = [];
  for (const name of (await Dir.globAsync("*", 0, { base })).sort()) {
    const path = getPath().join(base, name);
    if (await File.isFileAsync(path)) files.push(name);
    else
      for (const file of await filesIn(path, [...ancestors, real])) files.push(`${name}/${file}`);
  }
  return files;
}

/** @noRailsEquivalent PERMANENT */
async function loadPathAssets(): Promise<LoadPathAsset[]> {
  const assets = new Map<string, LoadPathAsset>();
  for (const base of loadPaths()) {
    for (const directory of (await Dir.globAsync("*", 0, { base })).sort()) {
      const dir = getPath().join(base, directory);
      if (!(await File.isDirectoryAsync(dir))) continue;
      for (const logicalPath of await filesIn(dir)) {
        if (!assets.has(logicalPath))
          assets.set(logicalPath, { logicalPath, file: getPath().join(dir, logicalPath) });
      }
    }
  }
  return [...assets.values()];
}

/** @noRailsEquivalent PERMANENT */
function isWorkspaceLinked(): boolean {
  return !import.meta.resolve(`${TRAILTIES}/trails`).includes("/node_modules/");
}

/** @noRailsEquivalent PERMANENT */
async function owningPackage(file: string): Promise<{ name: string; dir: string } | undefined> {
  const installed = /^.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(file);
  if (installed !== null) return { name: installed[1], dir: installed[0] };
  const path = getPath();
  for (let dir = path.dirname(file); path.dirname(dir) !== dir; dir = path.dirname(dir)) {
    const manifest = path.join(dir, "package.json");
    if (!(await getFs().exists(manifest))) continue;
    const { name } = JSON.parse(await getFs().readFile(manifest, "utf8")) as { name?: string };
    if (name !== undefined) return { name, dir: `${dir}/` };
  }
  return undefined;
}

type Node = { type: string; start: number; end: number } & Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
function nodesOf(node: unknown, nodes: Node[] = []): Node[] {
  if (typeof node !== "object" || node === null) return nodes;
  if (typeof (node as Node).type === "string") nodes.push(node as Node);
  for (const child of Object.values(node)) nodesOf(child, nodes);
  return nodes;
}

/** @noRailsEquivalent PERMANENT */
function literal(node: unknown): string | undefined {
  const { type, value } = (node ?? {}) as Partial<Node>;
  return type === "Literal" && typeof value === "string" ? value : undefined;
}

/** @noRailsEquivalent PERMANENT */
function requireResolved(node: Node): string | undefined {
  const { object, property } = (node.callee ?? {}) as Partial<Node>;
  if ((property as Node | undefined)?.name !== "resolve") return undefined;
  const { type, callee, arguments: args } = object as Node;
  if (type !== "CallExpression" || (callee as Node).name !== "createRequire") return undefined;
  const { object: meta, property: name } = ((args as Node[])[0] ?? {}) as Partial<Node>;
  if ((meta as Node | undefined)?.type !== "MetaProperty" || (name as Node).name !== "url")
    return undefined;
  const [id, ...rest] = node.arguments as Node[];
  return rest.length === 0 ? literal(id) : undefined;
}

/** @noRailsEquivalent PERMANENT */
async function resolveBundled(
  context: Rollup.PluginContext,
  source: string,
  importer: string,
  isWorker: boolean,
): Promise<string | undefined> {
  const resolved = await context.resolve(source, importer, { skipSelf: true });
  if (resolved === null || resolved.id.startsWith("__vite-optional-peer-dep:")) return undefined;
  if (isWorker && WASM_VIPS.test(resolved.id)) return undefined;
  return resolved.id.replace(/\?.*$/, "");
}

/** @noRailsEquivalent PERMANENT */
async function facadeModule(
  context: Rollup.PluginContext,
  file: string,
): Promise<string | undefined> {
  if (!getPath().isAbsolute!(file) || !/\.m?js$/.test(file)) return undefined;
  const { body } = context.parse(await getFs().readFile(file, "utf8")) as unknown as {
    body: Node[];
  };
  if (!body.some(({ type }) => type.startsWith("Export"))) return undefined;
  const from = `from ${JSON.stringify(file)};\n`;
  const isDefaulted = body.some(
    ({ type, specifiers }) =>
      type === "ExportDefaultDeclaration" ||
      (type === "ExportNamedDeclaration" &&
        (specifiers as Node[]).some(({ exported }) => (exported as Node).name === "default")),
  );
  return `export * ${from}${isDefaulted ? `export { default } ${from}` : ""}`;
}

/** @noRailsEquivalent PERMANENT */
async function missingPackage(
  context: Rollup.PluginContext,
  source: string,
  importer: string,
  isWorker: boolean,
): Promise<string | undefined> {
  const file = await resolveBundled(context, source, importer, isWorker);
  if (file === undefined) return source;
  if (!getPath().isAbsolute!(file) || !/\.m?js$/.test(file)) return undefined;
  const { body } = context.parse(await getFs().readFile(file, "utf8")) as unknown as {
    body: Node[];
  };
  for (const statement of body) {
    const dependency = literal(statement.source);
    if (dependency === undefined) continue;
    if ((await resolveBundled(context, dependency, file, isWorker)) === undefined)
      return dependency;
  }
  return undefined;
}

/** @noRailsEquivalent PERMANENT */
async function packageDirnameCall(root: string, ownerDir: string, dir: string): Promise<string> {
  const args = [ownerDir, dir].map((dir) =>
    JSON.stringify(normalizePath(getPath().relative!(root, dir))),
  );
  if (await File.isDirectoryAsync(getPath().join(dir, "app"))) args.push("true");
  return `packageDirname(import.meta.dirname, ${args.join(", ")})`;
}

/** @noRailsEquivalent PERMANENT */
async function frameworkTemplates(context: Rollup.PluginContext, root: string): Promise<string> {
  const imports = [
    `import { packageDirname } from "${RUNTIME}";`,
    'import { loadIseqEval, registerCompiledFiles } from "@blazetrails/ruby-compat";',
  ];
  const body: string[] = [];
  let importer = RUNTIME_FILE;
  for (const [source, rel] of TEMPLATE_OWNERS) {
    const file = await resolveBundled(context, source, importer, false);
    if (file === undefined) throw new RuntimeError(`Cannot find ${source} from ${importer}`);
    importer = file;
    const dir = getPath().join(getPath().dirname(file), rel);
    const base = getPath().join(dir, "templates");
    const { dir: ownerDir } = (await owningPackage(file))!;
    body.push(`await register(${await packageDirnameCall(root, ownerDir, dir)} + "/templates", {`);
    for (const template of (await Dir.globAsync("**/*.tse", 0, { base })).sort()) {
      const full = getPath().join(base, template);
      const name = `template${imports.length}`;
      imports.push(`import * as ${name} from ${JSON.stringify(`${full}.js`)};`);
      const text = JSON.stringify(await getFs().readFile(full, "utf8"));
      body.push(`  ${JSON.stringify(template)}: async () => ({ ...${name}, source: ${text} }),`);
    }
    body.push("});");
  }
  return [
    ...imports,
    "async function register(root, templates) {",
    "  registerCompiledFiles(root, templates);",
    "  for (const name of Object.keys(templates)) await loadIseqEval(`${root}/${name}`);",
    "}",
    ...body,
    "",
  ].join("\n");
}

/** @noRailsEquivalent PERMANENT */
async function rewritePackageModule(
  context: Rollup.PluginContext,
  root: string,
  code: string,
  file: string,
  isWorker: boolean,
): Promise<{ code: string; map: null } | null> {
  const nodes = nodesOf(context.parse(code));
  const edits: [number, number, string][] = [];
  const functions = nodes.filter(({ type }) => /Function/.test(type));
  const owner = await owningPackage(file);
  const constants = new Map<unknown, string>();
  for (const { type, id, init } of owner?.name === TRAILTIES ? nodes : []) {
    const value = type === "VariableDeclarator" ? literal(init) : undefined;
    if (value !== undefined) constants.set((id as Node).name, value);
  }
  const registered = new Set(
    nodes.flatMap(({ type, callee, arguments: args }) =>
      type === "CallExpression" &&
      ((callee as Node).property as Node | undefined)?.name === "register"
        ? (args as Node[]).map(({ start }) => start)
        : [],
    ),
  );
  let prelude = "";
  for (const node of nodes) {
    const { type, start, end, object, property, source } = node;
    if (type === "ImportExpression") {
      const value = literal(source) ?? constants.get((source as Node).name);
      if (value === undefined) continue;
      const missing = await missingPackage(context, value, file, isWorker);
      if (missing === undefined) {
        const isTopLevel = !functions.some((fn) => fn.start <= start && end <= fn.end);
        const target = isTopLevel
          ? ((await resolveBundled(context, value, file, isWorker)) ?? value)
          : value;
        if ((await facadeModule(context, target)) !== undefined) {
          edits.push([start, end, `import(${JSON.stringify(FACADE + target)})`]);
        } else if (literal(source) === undefined) {
          edits.push([start, end, `import(${JSON.stringify(value)})`]);
        }
        continue;
      }
      const message = `Cannot find package '${missing}' imported from ${owner?.name ?? "the bundle"}`;
      context.warn(`${message}: the bundle leaves out import("${value}") of ${file}`);
      const error = `Object.assign(new Error(${JSON.stringify(message)}), { code: "ERR_MODULE_NOT_FOUND" })`;
      edits.push([start, end, `Promise.reject(${error})`]);
    } else if (type === "CallExpression") {
      const value = requireResolved(node);
      if (value === undefined || !MANIFEST.test(value)) continue;
      const manifest = await resolveBundled(context, value, file, isWorker).catch(() => undefined);
      if (manifest === undefined || !getPath().isAbsolute!(manifest)) continue;
      prelude = `import { packageDirname } from "${RUNTIME}";`;
      const dir = getPath().dirname(manifest);
      edits.push([start, end, `(${await packageDirnameCall(root, dir, dir)} + "/package.json")`]);
    } else if (
      owner !== undefined &&
      type === "MemberExpression" &&
      (object as Node).type === "MetaProperty" &&
      (["dirname", "filename"].includes((property as Node).name as string) ||
        ((property as Node).name === "url" && registered.has(start)))
    ) {
      prelude = `import { packageDirname } from "${RUNTIME}";`;
      const dirname = await packageDirnameCall(root, owner.dir, getPath().dirname(file));
      const basename = JSON.stringify(`/${getPath().basename(file)}`);
      const { name } = property as Node;
      const filename = `(${name === "url" ? '"file://" + ' : ""}${dirname} + ${basename})`;
      edits.push([start, end, name === "dirname" ? dirname : filename]);
    }
  }
  if (edits.length === 0) return null;
  let rewritten = code;
  for (const [start, end, text] of edits.sort(([a], [b]) => b - a)) {
    rewritten = rewritten.slice(0, start) + text + rewritten.slice(end);
  }
  return { code: prelude + rewritten, map: null };
}

/** @noRailsEquivalent PERMANENT */
async function applicationFiles(root: string): Promise<string[]> {
  const { Trails } = await import("@blazetrails/trailties/trails");
  const { main, once } = Trails.autoloaders;
  const dirs = [main, once]
    .flatMap((loader) => loader.dirs() as readonly string[])
    .map((dir) => `${normalizePath(getPath().relative!(root, dir))}/`);
  const { application } = Trails;
  for (const railtie of application ? [application, ...application.railties()] : []) {
    const { paths } = railtie as Partial<Engine>;
    for (const path of paths === undefined ? [] : ENGINE_PATHS) {
      for (const file of paths!
        .call(railtie as Engine)
        .get(path)
        ?.existent() ?? []) {
        const rel = normalizePath(getPath().relative!(root, file));
        dirs.push((await File.isDirectoryAsync(file)) ? `${rel}/` : rel);
      }
    }
  }
  const { I18n } = TopLevel as { I18n?: { loadPath(): (string | string[])[] } };
  for (const file of I18n?.loadPath().flat() ?? []) {
    if (/\.[cm]?[jt]s$/.test(file)) dirs.push(normalizePath(getPath().relative!(root, file)));
  }
  const found = new Set<string>();
  for (const file of ["config.ts", "config.js", "app/", "config/", "lib/", ...dirs]) {
    const full = getPath().join(root, file);
    if (!(await getFs().exists(full))) continue;
    found.add(file);
    if (!file.endsWith("/")) continue;
    for (const child of await Dir.globAsync("**/*", 0, { base: full })) {
      if (await File.isDirectoryAsync(File.join(full, child))) found.add(`${file}${child}/`);
      else if (/\.([cm]?[jt]s|tse)$/.test(child)) found.add(`${file}${child}`);
    }
  }
  return [...found].sort();
}

/** @noRailsEquivalent PERMANENT */
function precompiledLibxml2(
  context: Rollup.PluginContext,
  code: string,
  wasm: Map<string, Uint8Array>,
): { code: string; map: null } {
  const binary = nodesOf(context.parse(code)).find(({ type, arguments: args }) => {
    const [argument] = type === "CallExpression" ? (args as Node[]) : [];
    return argument !== undefined && literal(argument)?.startsWith("\0asm");
  });
  const instantiate = "WebAssembly.instantiate(";
  const compile = "new WebAssembly.Module(";
  if (binary === undefined || [instantiate, compile].some((s) => code.split(s).length !== 2)) {
    throw new RuntimeError("libxml2-wasm does not compile its WebAssembly where it is expected to");
  }
  const text = literal((binary.arguments as Node[])[0])!;
  wasm.set(
    LIBXML2_WASM,
    Uint8Array.from(text, (char) => (~char.charCodeAt(0) >> 8) & char.charCodeAt(0)),
  );
  const imports = [`import libxml2Module from "${LIBXML2_WASM}";`];
  const callbacks: string[] = [];
  const vector = (bytes: number[]): number[] => [bytes.length | 128, 0, ...bytes];
  for (const signature of LIBXML2_CALLBACKS) {
    const name = `./libxml2-callback-${signature}.wasm`;
    const [result, ...params] = [...signature].map((type) => (type === "v" ? [] : [0x7f]));
    const type = [1, 0x60, ...vector(params.flat()), ...vector(result)];
    const bytes = Uint8Array.of(
      ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
      ...[1, ...vector(type)],
      ...[2, 7, 1, 1, 0x65, 1, 0x66, 0, 0],
      ...[7, 5, 1, 1, 0x66, 0, 0],
    );
    wasm.set(name, bytes);
    imports.push(`import callback${callbacks.length} from "${name}";`);
    callbacks.push(`"${bytes.join()}": callback${callbacks.length}`);
  }
  const body = `${code.slice(0, binary.start)}libxml2Module${code.slice(binary.end)}`
    .replace(instantiate, "instantiateModule(")
    .replace(compile, "callbackModule(");
  return {
    code: `${imports.join("\n")}
const callbacks = { ${callbacks.join(", ")} };
function callbackModule(bytes) {
  if (!Object.hasOwn(callbacks, bytes.join())) throw new Error("No precompiled libxml2 callback has this signature");
  return callbacks[bytes.join()];
}
async function instantiateModule(module, imports) {
  return { instance: await WebAssembly.instantiate(module, imports) };
}
${body}`,
    map: null,
  };
}

/** @noRailsEquivalent PERMANENT */
function bundleOutput(isWorker: boolean): Rollup.OutputOptions {
  const url = isWorker ? JSON.stringify(WORKER_URL) : "import.meta.url";
  return {
    format: "es",
    entryFileNames: isWorker ? "worker.js" : "handler.mjs",
    chunkFileNames: "[name]-[hash].mjs",
    codeSplitting: !isWorker,
    keepNames: true,
    ...(isWorker ? { paths: (id) => (/^\.|:/.test(id) ? id : `node:${id}`) } : {}),
    banner: `import{createRequire as __cr}from'node:module';globalThis.require??=__cr(${url});`,
  };
}

/** @noRailsEquivalent PERMANENT */
export function trailsPlugin(options: TrailsPluginOptions = {}): Plugin<TrailsPluginApi> {
  const autoload = autoloadPlugin(applicationRoot);
  let root = "";
  const target = options.target ?? "node";
  if (!Object.hasOwn(ENTRIES, target)) {
    throw new ArgumentError(
      `Unknown trailsPlugin target ${JSON.stringify(target)}: expected one of ${Object.keys(ENTRIES).join(", ")}`,
    );
  }
  const isWorker = target === "cloudflare-worker";
  const isOneBundle = target !== "node";
  const bundledDirs = new Set<string>();
  let vipsDir: string | undefined;
  let assets: LoadPathAsset[] = [];
  const wasm = new Map<string, Uint8Array>();
  let isNoExternal: ((name: string) => boolean) | undefined;
  let isBuilding = false;
  let entry = "";
  let ownBuild: BuildEnvironmentOptions = {};
  const watchers = new Set<(file: string) => void>();
  const notify = (file: string) => {
    for (const watcher of watchers) watcher(file);
  };

  const api: TrailsPluginApi = {
    server: options.server ?? false,
    app: options.app,

    async load(server, path) {
      const { runner } = server.environments.ssr as RunnableDevEnvironment;
      const { Trails } = await import("@blazetrails/trailties/trails");
      const framework = await runner.import<{ Trails: unknown }>(FRAMEWORK);
      if (framework.Trails !== Trails) {
        throw new RuntimeError(
          `${TRAILTIES} was loaded twice: the copy Vite's module runner evaluates is not the one \`trails server\` runs. Keep ${TRAILTIES} external to the ssr environment`,
        );
      }
      const graph = `${getPath().pathToFileURL!(root).href}/`;
      setLoadImporter((url) =>
        url.startsWith(graph) && !url.slice(graph.length).includes("node_modules/")
          ? runner.import(url)
          : import(url),
      );
      await runner.import(path);
      Trails.autoloaders.main.invalidator = async (isReloadable) => {
        const { moduleGraph } = server.environments.ssr;
        const tables = new Set<string>();
        const isStale = (file: string | null) => {
          if (file?.startsWith(`${root}/`) && file.endsWith(AUTOLOAD_FILE)) tables.add(file);
          else if (file === null || !isReloadable(file)) return false;
          return true;
        };
        for (const module of moduleGraph.idToModuleMap.values()) {
          if (isStale(module.file)) moduleGraph.invalidateModule(module);
        }
        for (const module of runner.evaluatedModules.idToModuleMap.values()) {
          if (isStale(module.file)) runner.evaluatedModules.invalidateModule(module);
        }
        for (const table of tables) await runner.import(table);
      };
      Trails.application!.config.beforeInitialize((app) => {
        app.config.fileWatcher = fileWatcher(root, watchers);
        const { middleware } = app.config;
        type Middleware = Parameters<typeof middleware.delete>[0];
        const { ViteAssets } = TopLevel as { ViteAssets?: { DevServerProxy: Middleware } };
        if (ViteAssets !== undefined) middleware.delete(ViteAssets.DevServerProxy);
      });
      Trails.application!.config.afterInitialize(() => {
        const { ViteAssets } = TopLevel as {
          ViteAssets?: { env(): Record<string, string | undefined> };
        };
        const json = ViteAssets?.env()["TRAILS_ENGINE_ASSETS"];
        if (json !== undefined) server.config.server.fs.allow.push(...loadPaths(json));
      });
    },

    async watchViews(server) {
      const { watchViews } = await import("@blazetrails/trails-tsc");
      const { logger } = server.config;
      return watchViews({
        cwd: root,
        onRebuild: ({ trigger = "" }) => notify(`${root}${VIEWS}${trigger}`),
        onError: (error, trigger = "") => {
          logger.error(`trails: the views were not rebuilt: ${error.message}`, { error });
          notify(`${root}${VIEWS}${trigger}`);
        },
      });
    },
  };
  const mountRackApp = rackMounter(api);

  return {
    ...autoload,
    name: "trails",
    enforce: "post",
    api,

    async config(config, { command }) {
      const isVitest = (config.plugins ?? [])
        .flat()
        .some((plugin) => plugin && "name" in plugin && /^vitest(:project)?$/.test(plugin.name));
      const testRoot = (config as { test?: { root?: string } }).test?.root;
      const hasViteRuby = "viteRuby" in config;
      const isClientBuild = hasViteRuby && command === "build" && !config.build?.ssr;
      if (isClientBuild && env.TRAILS_ENGINE_ASSETS === undefined)
        this.warn(
          "The build has only the application's own app/assets, not the engines' or a directory the application configures: run it with `bin/vite build`",
        );
      let entrypoints: [name: string, file: string][] = [];
      if (isClientBuild) {
        assets = await loadPathAssets();
        const { entrypoints: listed = [] } = config.viteRuby as { entrypoints?: string[][] };
        const { input } = config.build?.rolldownOptions ?? config.build?.rollupOptions ?? {};
        const inputs = typeof input === "object" && !Array.isArray(input) ? input : {};
        const built = new Set([...listed.map(([, file]) => file), ...Object.values(inputs)]);
        for (const [name, file] of Object.entries(inputs)) {
          if (HTML.test(file) && loadPaths().some((path) => file.startsWith(`${path}/`)))
            delete inputs[name];
        }
        entrypoints = assets
          .filter(({ file }) => !built.has(file))
          .map(({ logicalPath, file }) => [`load-path//${logicalPath}`, file]);
      }
      const enginePaths = env.TRAILS_ENGINE_ASSETS === undefined ? [] : loadPaths();
      const fs = hasViteRuby
        ? { allow: [searchForWorkspaceRoot(config.root ?? "."), ...enginePaths] }
        : {};
      const base = {
        ...autoload.config(config),
        ...(isVitest && testRoot != null ? { root: testRoot } : {}),
        ...(hasViteRuby && !isVitest ? { server: { fs } } : {}),
        ...(entrypoints.length > 0
          ? {
              viteRuby: { entrypoints },
              build: {
                rolldownOptions: {
                  input: Object.fromEntries(entrypoints.filter(([, file]) => isEntrypoint(file))),
                },
              },
            }
          : {}),
      };
      isBuilding = options.target !== undefined && command === "build" && !config.build?.ssr;
      if (isBuilding) {
        root = normalizePath(await applicationRoot(config.root ?? "."));
        const own = ENTRIES[target];
        const isTyped = await getFs().exists(getPath().join(root, `${own}.ts`));
        entry = normalizePath(
          getPath().join(root, options.entry ?? `${own}.${isTyped ? "ts" : "js"}`),
        );
        ownBuild = config.environments?.ssr?.build ?? {};
        return {
          ...base,
          builder: {},
          environments: {
            ssr: {
              ...(isWorker
                ? {
                    define: {
                      "import.meta.url": JSON.stringify(WORKER_URL),
                      "import.meta.filename": JSON.stringify(WORKER_FILE),
                    },
                  }
                : {}),
              resolve: {
                ...(isOneBundle
                  ? { noExternal: true }
                  : isWorkspaceLinked()
                    ? { external: true }
                    : {}),
                ...(isWorker
                  ? { conditions: ["workerd", "worker"], builtins: [/^node:/, /^cloudflare:/] }
                  : {}),
              },
            },
          },
        };
      }
      if (!api.server) return base;
      root = await applicationRoot(config.root ?? ".");
      const roots = [...new Set([root, (await applicationDir(config.root ?? ".")) ?? root])];
      const unserved = roots.flatMap((dir) => {
        const pattern = dir.replace(/[\\*?[\]{}()!+@|]/g, "\\$&");
        return UNSERVED.map((name) => `${pattern}/${name}/**`);
      });
      const unwatched = roots.flatMap((dir) => UNWATCHED.map((name) => getPath().join(dir, name)));
      return {
        ...base,
        environments: {
          ssr: {
            ...(isWorkspaceLinked() ? { resolve: { external: true } } : {}),
            dev: {
              createEnvironment: (name, config) =>
                createRunnableDevEnvironment(name, config, {
                  runnerOptions: { hmr: { logger: false } },
                }),
            },
          },
        },
        server: {
          fs: { ...fs, deny: [...VITE_DENY, "*.key", ...unserved] },
          watch: {
            ignored: [
              (file: string) => unwatched.some((dir) => file === dir || file.startsWith(`${dir}/`)),
            ],
          },
        },
      };
    },

    configEnvironment(name, config) {
      if (!isBuilding || name !== "ssr") return;
      const external = config.build?.rollupOptions?.external ?? [];
      const noExternal = config.resolve?.noExternal;
      const isBundled = noExternal === true;
      if (typeof noExternal !== "boolean" && [noExternal ?? []].flat().length > 0) {
        const isLeftExternal = createFilter(undefined, noExternal, { resolve: false });
        isNoExternal = (name) => !isLeftExternal(name);
      }
      config.build = mergeConfig<{ build: BuildEnvironmentOptions }, object>(
        {
          build: {
            outDir: getPath().join(root, "dist"),
            emptyOutDir: true,
            copyPublicDir: false,
            target: isWorker ? "es2023" : isOneBundle ? "node22" : "esnext",
            minify: false,
            rollupOptions: {
              input: entry,
              ...(isWorker ? { platform: "neutral" } : {}),
              output: isOneBundle
                ? bundleOutput(isWorker)
                : {
                    format: "es",
                    entryFileNames: ({ name }) => (name === "config" ? "server.js" : "[name].js"),
                    preserveModules: true,
                    preserveModulesRoot: root,
                    paths: (id) => (getPath().isAbsolute!(id) ? `${EXTERNAL}${id}` : id),
                  },
            },
          },
        },
        { build: ownBuild },
      ).build;
      config.build!.rollupOptions!.external = (id, importer, isResolved) => {
        const isExternal =
          typeof external === "function"
            ? external(id, importer, isResolved)
            : [external]
                .flat()
                .some((own) => (typeof own === "string" ? own === id : own.test(id)));
        if (isExternal) return true;
        if (isBundled || !isResolved || !getPath().isAbsolute!(id)) return false;
        const file = normalizePath(id);
        for (const dir of bundledDirs) {
          if (file.startsWith(dir) && !file.slice(dir.length).includes("node_modules/")) {
            return false;
          }
        }
        return (
          /\.[cm]?js$/.test(file) &&
          (file.includes("/node_modules/") || !file.startsWith(`${root}/`))
        );
      };
    },

    async buildStart() {
      if (!isBuilding || this.environment.name !== "ssr") return;
      const { buildAutoload } = await import("@blazetrails/trails-tsc");
      await buildAutoload({ cwd: root, views: true, locales: isOneBundle });
    },

    transform(code, id) {
      if (!isBuilding || this.environment.name !== "ssr") return autoload.transform(code, id);
      const file = id.replace(/\?.*$/, "");
      if (!file.startsWith(`${root}/`) || file.includes("/node_modules/")) {
        if (isWorker && LIBXML2.test(file)) return precompiledLibxml2(this, code, wasm);
        if (TZINFO.test(file)) {
          return { code: `${code}\nimport "./tzinfo-data/load-path.js";`, map: null };
        }
        if (
          !isOneBundle ||
          !/\bimport(?:\.meta\.(?:(?:dir|file)name|url)|\s*\()|\bcreateRequire\b/.test(code)
        )
          return null;
        return rewritePackageModule(this, root, code, file, isWorker);
      }
      const path = file.slice(root.length);
      if (isOneBundle && path === BOOT_FILE) {
        return { code: `import "${FILES}";${code}\nimport "${TEMPLATES}";\n`, map: null };
      }
      if (isOneBundle && APPLICATION_FILE.test(path)) {
        return { code: `import "${FILES}";${code}`, map: null };
      }
      if (file === entry && RACKUP_FILE.test(path)) {
        return { code: `${code}\nexport { Config as Server };`, map: null };
      }
      if (!ENVIRONMENT_FILE.test(path)) return null;
      return { code: `import ${JSON.stringify(`${root}${INSTALL_FILE}`)};${code}`, map: null };
    },

    async buildApp(builder) {
      if (!isBuilding) return;
      const { client, ssr } = builder.environments;
      const { input } = client.config.build.rollupOptions;
      const index = getPath().join(client.config.root, "index.html");
      if (input === undefined && !(await getFs().exists(index))) await builder.build(ssr);
    },

    renderChunk(code, { fileName }, { dir }) {
      if (!code.includes(EXTERNAL)) return null;
      const from = getPath().dirname(getPath().join(dir!, fileName));
      const rendered = code.replace(EXTERNAL_IMPORT, (_match, _quote, id: string) =>
        JSON.stringify(normalizePath(getPath().relative!(from, id))),
      );
      return { code: rendered, map: null };
    },

    async generateBundle() {
      if (this.environment.name === "client" && assets.length > 0) {
        const { root } = this.environment.config;
        const manifest: Record<string, { file: string; src: string }> = {};
        const loadPath: Record<string, string> = {};
        for (const { logicalPath, file } of assets) {
          const id = isEntrypoint(file) ? await File.realpathAsync(file) : file;
          const src = normalizePath(getPath().relative!(root, id));
          loadPath[logicalPath] = src;
          if (!HTML.test(file)) continue;
          const source = await getFs().readFile(file);
          const ref = this.emitFile({ type: "asset", name: File.basename(file), source });
          manifest[src] = { file: this.getFileName(ref), src };
        }
        for (const [name, json] of Object.entries({ html: manifest, "load-path": loadPath })) {
          const source = JSON.stringify(json, null, 2);
          this.emitFile({ type: "asset", fileName: `.vite/manifest-${name}.json`, source });
        }
      }
      if (this.environment.name !== "ssr") return;
      for (const [fileName, source] of wasm)
        this.emitFile({ type: "asset", fileName: fileName.slice(2), source });
      if (vipsDir === undefined) return;
      for (const fileName of [
        VIPS_FILE,
        ...(await Dir.globAsync("*.wasm", 0, { base: vipsDir })),
      ]) {
        const source = await getFs().readFile(getPath().join(vipsDir, fileName));
        this.emitFile({ type: "asset", fileName, source });
      }
    },

    resolveId: {
      order: "pre",
      async handler(source, importer, options) {
        if (source === FRAMEWORK) return `${root}${FRAMEWORK_FILE}`;
        if (source === RUNTIME && isBuilding) return RUNTIME_FILE;
        if (source.startsWith(FACADE)) return `\0${source}`;
        if (source === FILES || source === TEMPLATES) return `\0${source}`;
        if (wasm.has(source)) return { id: source, external: "absolute" };
        const isServer = isBuilding && this.environment.name === "ssr";
        if (source === "wasm-vips" && isServer && isOneBundle && !isWorker) {
          const resolved = await resolveBundled(this, source, importer!, isWorker);
          if (resolved === undefined) return undefined;
          vipsDir = getPath().dirname(resolved);
          return { id: `./${VIPS_FILE}`, external: "absolute" };
        }
        if (isNoExternal !== undefined && this.environment.name === "ssr") {
          const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
          const file = normalizePath(resolved?.id ?? "").replace(/\?.*$/, "");
          const owner = getPath().isAbsolute!(file) ? await owningPackage(file) : undefined;
          const [specifier] = /^(?:@[^/]+\/)?[^./@][^/]*/.exec(source) ?? [];
          if (
            owner !== undefined &&
            !`${root}/`.startsWith(owner.dir) &&
            [owner.name, specifier].some((name) => name !== undefined && isNoExternal!(name))
          ) {
            bundledDirs.add(owner.dir);
          }
        }
        return autoload.resolveId(source, importer);
      },
    },

    async load(id) {
      if (id === `\0${FILES}`) {
        const files = JSON.stringify(await applicationFiles(root));
        return `import { mountApplication } from "${RUNTIME}";\nmountApplication(import.meta.dirname, ${files});\n`;
      }
      if (id.startsWith(`\0${FACADE}`)) return facadeModule(this, id.slice(FACADE.length + 1));
      if (id === `\0${TEMPLATES}`) return frameworkTemplates(this, root);
      if (id.endsWith(FRAMEWORK_FILE)) return `export { Trails } from "${TRAILTIES}/trails";\n`;
      return autoload.load(id);
    },

    hotUpdate({ file }) {
      if (!api.server || this.environment.name !== "ssr") return;
      if (!file.startsWith(`${root}${VIEWS}`)) notify(file);
      return [];
    },

    async configureServer(server: ViteDevServer) {
      if (!api.server && api.app === undefined) return;
      if (api.server) {
        server.watcher.add(root);
        server.restart = async () => {
          server.config.logger.warn("Restart `trails server` to apply the Vite config change");
        };
      }
      return mountRackApp(server);
    },
  };
}

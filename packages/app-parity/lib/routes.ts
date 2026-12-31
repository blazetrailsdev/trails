import type { FileResult, ItemResult, RubyFile } from "./app-compare.js";
import { snakeToCamel } from "./conventions.js";
import type { App } from "./load-config.js";
import { tsSettings } from "./settings.js";
import { File, framework, getPath, globFiles } from "./sibling.js";

type RubyValue =
  | string
  | number
  | boolean
  | null
  | RubyValue[]
  | { sym: string }
  | { regexp: string }
  | { hash: [RubyValue, RubyValue][] }
  | { redirect: RubyValue[] }
  | { code: string };

export interface RubyRoute {
  call?: string;
  args: RubyValue[];
  body?: RubyRoute[];
  draws: number;
  inside?: number;
  line: number;
  source: string;
}

type Options = Record<string, unknown>;
type Mapper = Record<string, (...args: unknown[]) => unknown>;

interface Route {
  verb: string;
  name: string | null;
  internal: boolean;
  path: { spec: object };
  app: { dispatcher(): boolean; rackApp(): { inspect?(): string } };
  parts: string[];
  requirements: Record<string, unknown>;
}

interface RouteSet {
  disableClearAndFinalize: boolean;
  addRoute(...args: unknown[]): Route;
  draw(block: (this: Mapper) => void): void;
  addUrlHelper(name: string, ...rest: unknown[]): unknown;
  addPolymorphicMapping(klass: string, ...rest: unknown[]): unknown;
}

type RouteSetClass = { newWithConfig(config: object): RouteSet };
type Row = { key: string; endpoint: string; name: string };
type Site = { file: string; line: number };
type Unread = Site & { source: string; detail: string; unreadCalls: number };

const ROUTES_TS = "config/routes.ts";
const VERBS = /^(get|post|put|patch|delete|options|connect|match)$/;
const NESTING = /^(collection|member|new|nested|shallow)$/;
const GEM_BLOCK = /^(devise_scope|as|(un)?authenticated|authenticate)$/;
const CAMELIZED = /^(shallow_path|shallow_prefix|path_names)$/;
const OPAQUE = /^(constraints|defaults|internal)$/;
const RACK_APP =
  /^(->|lambda\b|proc\b|(::)?([A-Z]\w*::)*[A-Z]\w*[a-z]\w*(\.(new|action)\b(\(.*\))?)?$)/s;
const rackApp = () => [404, {}, []];

function routeSet(RouteSet: RouteSetClass, apiOnly: boolean) {
  const set = RouteSet.newWithConfig({ apiOnly });
  set.disableClearAndFinalize = true;
  const rows: Row[] = [];
  const { addRoute, addUrlHelper, addPolymorphicMapping } = set;
  set.addRoute = (...args) => {
    const route = addRoute.apply(set, args);
    if (!route.internal) rows.push(rowOf(route));
    return route;
  };
  set.addUrlHelper = (name, ...rest) => {
    rows.push({ key: `direct ${name}`, endpoint: "", name: "" });
    return addUrlHelper.call(set, name, ...rest);
  };
  set.addPolymorphicMapping = (klass, ...rest) => {
    rows.push({ key: `resolve ${klass}`, endpoint: "", name: "" });
    return addPolymorphicMapping.call(set, klass, ...rest);
  };
  return { set, rows };
}

function rowOf({ verb, name, path, app, parts, requirements }: Route): Row {
  const part = (at: string) => (parts.includes(at) ? `:${at}` : String(requirements[at]));
  const redirect = app.dispatcher()
    ? null
    : app
        .rackApp()
        .inspect?.()
        .match(/^redirect\(.*/);
  const target = app.dispatcher() ? `${part("controller")}#${part("action")}` : "a Rack app";
  const key = `${verb} ${String(path.spec)}`.trim();
  return { key, endpoint: redirect?.[0] ?? target, name: name ?? "" };
}

function mountedApp(app: RubyValue): unknown {
  const code = app !== null && typeof app === "object" && "code" in app ? app.code : "";
  if (!/^(::)?[A-Z]\w*(::[A-Z]\w*)*$/.test(code)) return rackApp;
  return Object.defineProperty(
    class {
      static call() {}
    },
    "name",
    { value: code.replace(/^::|::Engine$/g, "") },
  );
}

function drawRuby(
  set: RouteSet,
  rows: readonly Row[],
  files: Readonly<Record<string, RubyRoute[]>>,
): { sites: Site[]; unread: Unread[] } {
  const sites: Site[] = [];
  const unread: Unread[] = [];
  const stemOf = (file: string): string => file.replace(/\.rb$/, "/");
  const roots = Object.keys(files).filter(
    (file) => !Object.keys(files).some((other) => file.startsWith(stemOf(other))),
  );
  const draw = (mapper: Mapper, root: string): void => {
    const read = (value: RubyValue, code?: unknown): unknown => {
      if (value === null || typeof value !== "object") return value;
      if (Array.isArray(value)) return value.map((v) => read(v, code));
      if ("sym" in value) return value.sym;
      if ("regexp" in value) return /.+/;
      if ("hash" in value) return options(value, code === undefined ? undefined : /.+/);
      if ("redirect" in value) return mapper.redirect(...value.redirect.map((v) => read(v)));
      if (code !== undefined) return code;
      throw new Error(`${value.code} is not a literal`);
    };
    const options = ({ hash }: { hash: [RubyValue, RubyValue][] }, code?: unknown): Options =>
      Object.fromEntries(
        hash.map(([key, value]) => {
          const isString = typeof key === "string";
          const name = String(read(key));
          if (name === "via") {
            const verbs = [read(value)].flat().map((v) => String(v).toUpperCase());
            return [name, verbs.includes("ALL") ? ":all" : verbs];
          }
          const isObject = value !== null && typeof value === "object";
          if (isString && isObject && "sym" in value) return [pathOf(name), `:${value.sym}`];
          const isApp = isObject && "code" in value && RACK_APP.test(value.code);
          const isKnown = OPAQUE.test(name) || (isApp && (isString || name === "to"));
          const known = code ?? (isKnown ? rackApp : undefined);
          const spelled = CAMELIZED.test(name) ? snakeToCamel(name) : name;
          return [isString ? pathOf(name) : spelled, read(value, known)];
        }),
      );
    const pathOf = (path: string): string => path.replace(/^:/, "/:");
    const replay = (calls: readonly RubyRoute[], file: string): void => {
      for (const node of calls) {
        const { line, source, draws, inside } = node;
        try {
          if (node.call === undefined) {
            throw new Error(inside === undefined ? "it is not a routing call" : "not read");
          }
          replayCall(node.call, node, file);
        } catch (error) {
          const reason = (error as Error).message.split("\n")[0];
          const held = `${inside} routing call${inside === 1 ? "" : "s"} inside`;
          const detail = inside === undefined ? reason : `${reason}, ${held}`;
          const unreadCalls = Math.max(draws, node.call === undefined ? 0 : 1);
          unread.push({ file, line, source, detail, unreadCalls });
        }
        while (sites.length < rows.length) sites.push({ file, line });
      }
    };
    const replayCall = (call: string, { args: given, body }: RubyRoute, file: string): void => {
      const args = [...given];
      const last = args.at(-1);
      const hash = last && typeof last === "object" && "hash" in last ? last : { hash: [] };
      if (hash === last) args.pop();
      const block = body && (() => replay(body, file));
      const blocks = block ? [block] : [];
      if (call === "mount") {
        const mounted = hash.hash.find(([key]) => typeof read(key, rackApp) === "function");
        const rest = options({ hash: hash.hash.filter((pair) => pair !== mounted) });
        if (mounted) rest.at = read(mounted[1]);
        mapper.mount(mountedApp(mounted ? mounted[0] : args[0]), null, rest);
        return;
      }
      if (call === "constraints") {
        mapper.constraints(args.length > 0 ? read(args[0], rackApp) : options(hash, /.+/), block);
        return;
      }
      if (GEM_BLOCK.test(call) && block) return block();
      const names = args.map((arg) => read(arg)).flat();
      if (VERBS.test(call)) {
        const paths = args.flat().map((arg, i) => {
          const isSymbol = arg !== null && typeof arg === "object" && "sym" in arg;
          return isSymbol ? `:${arg.sym}` : pathOf(String(names[i]));
        });
        if (paths.length === 0) mapper[call](options(hash));
        for (const path of paths) mapper[call](path, options(hash));
      } else if (NESTING.test(call) && block) mapper[call](block);
      else if (call === "controller" && block) mapper.controller(names[0], block);
      else if (call === "defaults" && block) mapper.defaults(options(hash), block);
      else if (call === "namespace" && block) {
        mapper.namespace(names[0], null, options(hash), block);
      } else if (call === "concern" && block) mapper.concern(names[0], null, block);
      else if (/^(resources?|concerns|scope|root)$/.test(call))
        mapper[call](...names, options(hash), ...blocks);
      else if (call === "direct") mapper.direct(names[0], {}, rackApp);
      else if (call === "resolve") mapper.resolve(...names, rackApp);
      else if (call === "draw") {
        const drawn = `${stemOf(root)}${String(names[0])}.rb`;
        if (!Object.hasOwn(files, drawn)) throw new Error(`${drawn} does not exist`);
        replay(files[drawn], drawn);
      } else throw new Error(block ? "not read" : "trails-parity cannot expand it");
    };
    replay(files[root], root);
  };
  set.draw(function () {
    for (const root of roots) draw(this, root);
  });
  return { sites, unread };
}

async function drawPort(tsRoot: string, set: RouteSet, Trails: object): Promise<void> {
  const load = (file: string) => import(getPath().pathToFileURL!(File.join(tsRoot, file)).href);
  const drawn = new Map<string, (this: Mapper) => void>();
  const own = set.draw.bind(set);
  set.draw = (block) =>
    own(function () {
      this.draw = (name) => {
        const drawRoutes = drawn.get(String(name));
        if (!drawRoutes) throw new Error(`config/routes/${String(name)}.ts exports no drawRoutes`);
        drawRoutes.call(this);
      };
      block.call(this);
    });
  const saved = Object.getOwnPropertyDescriptor(Trails, "application")!;
  Object.defineProperty(Trails, "application", {
    configurable: true,
    value: { routes: () => set },
  });
  try {
    for (const file of await globFiles(tsRoot, "config/routes/**/*.ts")) {
      const { drawRoutes } = await load(file);
      if (drawRoutes) drawn.set(file.slice("config/routes/".length, -".ts".length), drawRoutes);
    }
    await load(ROUTES_TS);
  } finally {
    Object.defineProperty(Trails, "application", saved);
  }
}

const portSpelling = (text: string): string =>
  text
    .replace(/^rails\//, "trails/")
    .replace(/\w[\w-]*/g, (word) => snakeToCamel(word.replaceAll("-", "_")));

function matchRows(ruby: readonly Row[], port: readonly Row[]): Map<Row, Row> {
  const spelledKey = ({ key }: Row): string =>
    key.replace(/(?<=[:*]|^(?:direct|resolve) )\w+/g, (word) => snakeToCamel(word));
  const left = new Set(port);
  const matched = new Map<Row, Row>();
  for (const isExact of [true, false]) {
    for (const row of ruby) {
      if (matched.has(row)) continue;
      const isSame = (a: string, b: string) => !isExact || portSpelling(a) === portSpelling(b);
      const alike = [...left].filter((other) => spelledKey(row) === spelledKey(other));
      const other = alike.find(({ endpoint }) => isSame(row.endpoint, endpoint));
      if (other && left.delete(other)) matched.set(row, other);
    }
  }
  return matched;
}

export async function compareRoutes(
  { tsRoot, levels }: Pick<App, "tsRoot" | "levels">,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<FileResult[]> {
  const files = Object.fromEntries(
    Object.entries(rubyFiles).flatMap(([file, { routes }]) => (routes ? [[file, routes]] : [])),
  );
  const [main] = Object.keys(files).sort((a, b) => a.length - b.length);
  if (main === undefined) return [];
  const resultOf = (rubyFile: string, tsFile: string | null, items: ItemResult[]): FileResult => {
    return { rubyFile, tsFile, surface: "api", items, extra: [] };
  };
  const failed = (what: string, error: unknown): string =>
    `${what}: ${(error as Error).message.split("\n")[0]}`;
  const loaded = await Promise.all(["trailties", "actionpack"].map(framework)).catch((error) =>
    failed("routes need @blazetrails/actionpack and trailties in the port", error),
  );
  if (typeof loaded === "string") return [{ ...resultOf(main, null, []), unsupported: loaded }];
  const [{ Trails }, { RouteSet }] = loaded as [{ Trails: object }, { RouteSet: RouteSetClass }];
  const isTrue = (settings: { name: string; value?: unknown }[], name: string): boolean =>
    settings.some((s) => s.name === name && s.value === true);
  const settings = rubyFiles["config/application.rb"]?.settings ?? [];
  const rails = routeSet(RouteSet, isTrue(settings, "api_only"));
  const { sites, unread } = drawRuby(rails.set, rails.rows, files);
  const application = File.join(tsRoot, "config/application.ts");
  const source = (await File.isFileAsync(application)) ? await File.readAsync(application) : "";
  const port = routeSet(RouteSet, isTrue(tsSettings(source, application), "apiOnly"));
  const isPorted = await File.isFileAsync(File.join(tsRoot, ROUTES_TS));
  let unsupported: string | undefined;
  if (isPorted && !levels.routes.disabled) {
    await drawPort(tsRoot, port.set, Trails).catch((error: unknown) => {
      unsupported = failed(`${ROUTES_TS} cannot be loaded`, error);
    });
  }
  const [ruby, ported] = [rails.rows, unsupported === undefined ? port.rows : []];
  const matched = matchRows(ruby, ported);
  const itemOf = ({ key, endpoint }: Row, line: number): Omit<ItemResult, "status"> => {
    const route = key.replace(/\(\.:format\)$/, "");
    return { name: `${key} ${endpoint}`.trim(), line, kind: "route", route };
  };
  const byFile = new Map<string, ItemResult[]>(Object.keys(files).map((file) => [file, []]));
  for (const [i, row] of ruby.entries()) {
    const other = matched.get(row);
    const item = itemOf(row, sites[i].line);
    let result: ItemResult = { ...item, status: other ? "matched" : "missing" };
    if (other && portSpelling(row.endpoint) !== portSpelling(other.endpoint)) {
      result = { ...item, status: "mismatched", detail: `${row.endpoint} → ${other.endpoint}` };
    }
    if (other && portSpelling(row.name) !== portSpelling(other.name)) {
      result.renamed = `${row.name || "no name"} → ${other.name || "no name"}`;
    }
    byFile.get(sites[i].file)!.push(result);
  }
  for (const { file, line, source: name, detail, unreadCalls } of unread) {
    const item = { name, line, kind: "route", route: name, detail, unreadCalls } as const;
    byFile.get(file)!.push({ ...item, status: "unresolved" });
  }
  const claimed = new Set(matched.values());
  for (const row of ported.filter((r) => !claimed.has(r))) {
    const detail = `only in ${ROUTES_TS}`;
    byFile.get(main)!.push({ ...itemOf(row, 1), status: "missing", detail });
  }
  return [...byFile].map(([file, items]) => ({
    ...resultOf(file, isPorted ? ROUTES_TS : null, items),
    ...(unsupported !== undefined && file === main && { unsupported }),
  }));
}

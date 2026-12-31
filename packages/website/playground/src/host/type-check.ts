import "./model-types/environment.ts";
import { virtualizeTseWithDeltas, type TseScope } from "@blazetrails/trails-tsc/plugins/tse";
import ts from "typescript-5";
import virtualizerUrl from "virtual:trails-virtualizer-url";
import type { LineDelta } from "@blazetrails/activerecord-cli/type-virtualization";
import { viewPosition, type Mapping } from "@blazetrails/browser-runtime/template-problems.ts";

/**
 * The model virtualizer, loaded once `./model-types/environment.ts` has given
 * ActiveSupport, which it imports, a filesystem: a static import would let the
 * bundler evaluate ActiveSupport's chunk first.
 */
let modelTypes: typeof import("./model-types/virtualizer.ts");

let macros: {
  packages: string;
  registered: Awaited<ReturnType<typeof modelTypes.registeredMacros>>;
};

/** Loads what `typeProblems` needs, apart from it so a failed load can be told from a failed check. */
export async function loadVirtualizer(files: Record<string, string> = {}): Promise<void> {
  modelTypes ??= await import(/* @vite-ignore */ virtualizerUrl);
  const manifest = ts.parseConfigFileTextToJson("/package.json", files["/package.json"] ?? "{}");
  const { dependencies, devDependencies } = manifest.config ?? {};
  const names = Object.keys({ ...dependencies, ...devDependencies });
  const packages = names.join("\0");
  if (macros?.packages === packages) return;
  macros = { packages, registered: await modelTypes.registeredMacros(names) };
}

export type TypeProblem = {
  path: string;
  line: number;
  column: number;
  message: string;
  severity: "warning";
};

const TSCONFIG = "/tsconfig.json";

(ts as unknown as { libMap: Map<string, string> }).libMap.set(
  "esnext.temporal",
  "lib.esnext.temporal.d.ts",
);

type FileSystemEntries = { files: readonly string[]; directories: readonly string[] };

/** `tsc`'s own `include` / `exclude` matcher, which `ts.sys.readDirectory` calls; TypeScript exports it untyped. */
const matchFiles = (ts as unknown as { matchFiles: MatchFiles }).matchFiles;
type MatchFiles = (
  path: string,
  extensions: readonly string[] | undefined,
  excludes: readonly string[] | undefined,
  includes: readonly string[] | undefined,
  useCaseSensitiveFileNames: boolean,
  currentDirectory: string,
  depth: number | undefined,
  getFileSystemEntries: (path: string) => FileSystemEntries,
  realpath: (path: string) => string,
) => string[];

function entries(files: Record<string, string>, dir: string): FileSystemEntries {
  const prefix = dir.endsWith("/") ? dir : `${dir}/`;
  const found = { files: new Set<string>(), directories: new Set<string>() };
  for (const path of Object.keys(files)) {
    if (!path.startsWith(prefix)) continue;
    const [name, ...rest] = path.slice(prefix.length).split("/");
    (rest.length ? found.directories : found.files).add(name);
  }
  return { files: [...found.files], directories: [...found.directories] };
}

function configHost(files: Record<string, string>): ts.ParseConfigHost {
  return {
    useCaseSensitiveFileNames: true,
    fileExists: (path) => path in files,
    readFile: (path) => files[path],
    readDirectory: (root, extensions, excludes, includes, depth) =>
      matchFiles(
        root,
        extensions,
        excludes,
        includes,
        true,
        "/",
        depth,
        (dir) => entries(files, dir),
        (p) => p,
      ),
  };
}

let config: ts.ParsedCommandLine = ts.parseJsonConfigFileContent({}, configHost({}), "/");

/**
 * The app's `tsconfig.json`, read as `tsc -p` reads it, with what the
 * playground cannot honour pinned: no emit, no `@types` packages, and the
 * framework's declarations taken as checked.
 */
function readConfig(files: Record<string, string>): ts.ParsedCommandLine {
  const text = files[TSCONFIG];
  const json =
    text === undefined ? {} : (ts.parseConfigFileTextToJson(TSCONFIG, text).config ?? {});
  const parsed = ts.parseJsonConfigFileContent(json, configHost(files), "/", undefined, TSCONFIG);
  parsed.options = { ...parsed.options, noEmit: true, skipLibCheck: true, types: [] };
  return parsed;
}

const IMPORT_META = "/lib/import-meta.d.ts";
const IMPORT_META_TEXT =
  "interface ImportMeta { readonly dirname: string; readonly filename: string }";

const ROUTES = "/lib/routes.d.ts";

/** What only the booted app knows about its types. */
export type BootedTypes = {
  helperNames: readonly string[];
  /**
   * Each `deviseFor` mapping: its name as its helpers spell it, by the app's own
   * inflections, and the app file its model is in, if the app has one.
   */
  deviseMappings: readonly { name: string; session: string; className: string; file?: string }[];
};

const NOTHING_BOOTED: BootedTypes = { helperNames: [], deviseMappings: [] };
let routesText = routesAugmentation(NOTHING_BOOTED);

const camelize = (name: string): string =>
  name.replace(/(?:^|[-_])(.)/gu, (_, c: string) => c.toUpperCase());

/**
 * trails-tsc's `emitRoutesAugmentation`: the booted app's
 * `routes.named_routes.helper_names`, and the helpers Devise defines for each
 * mapping, typed on every controller and, as `ViewHelpers`, in its views. A
 * mailer's views have only the `_url` helpers.
 */
function routesAugmentation({ helperNames, deviseMappings }: BootedTypes): string {
  const route = (name: string) => `${name}(...args: unknown[]): string;`;
  const inMailerViews = helperNames.filter((name) => name.endsWith("Url")).map(route);
  const inViews = [
    ...helperNames.map(route),
    ...deviseMappings.flatMap(({ name, session, className, file }) => {
      const model = file
        ? `import(${JSON.stringify(file)}).${className.split("::").at(-1)} | null`
        : "unknown";
      return [
        `is${name}SignedIn(): Promise<boolean>;`,
        `current${name}(): Promise<${model}>;`,
        `${session}(): Promise<Record<string, unknown> | null>;`,
      ];
    }),
  ].join(" ");
  const members = [
    inViews,
    ...deviseMappings.map(
      ({ name }) => `authenticate${name}Bang(opts?: Record<string, unknown>): Promise<unknown>;`,
    ),
  ].join(" ");
  return `export interface ViewHelpers { ${inViews} }
export interface MailerViewHelpers { ${inMailerViews.join(" ")} }
declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base { ${members} }
    interface API { ${members} }
  }
}`;
}

let service: ts.LanguageService | null = null;
let declarations: Record<string, string> = {};
let app: Record<string, string> = {};
const versions = new Map<string, number>();

function read(path: string): string | undefined {
  if (path === ROUTES) return routesText;
  return path === IMPORT_META ? IMPORT_META_TEXT : (app[path] ?? declarations[path]);
}

function languageService(): ts.LanguageService {
  service ??= ts.createLanguageService(
    {
      getCompilationSettings: () => config.options,
      getScriptFileNames: () => [...config.fileNames, ...views.keys(), IMPORT_META, ROUTES],
      getScriptVersion: (path) => String(versions.get(path) ?? 0),
      getScriptSnapshot: (path) => {
        const text = read(path);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => "/",
      getDefaultLibFileName: (options) => `/lib/${ts.getDefaultLibFileName(options)}`,
      fileExists: (path) => read(path) !== undefined,
      readFile: read,
      directoryExists: (dir) => {
        const prefix = dir.endsWith("/") ? dir : `${dir}/`;
        return [app, declarations].some((files) =>
          Object.keys(files).some((p) => p.startsWith(prefix)),
        );
      },
    },
    ts.createDocumentRegistry(),
  );
  return service;
}

/** Each `.tse` view, as the `.ts` module `trails-tsc` checks it as, keyed by `<view>.ts`. */
const views = new Map<string, { source: string; scope: string; mappings: readonly Mapping[] }>();

const VIEWS = "/app/views/";
const MAILERS = "/app/mailers/";

function mailerLayouts(files: Record<string, string>): Set<string> {
  const layouts = Object.entries(files)
    .filter(([path]) => path.startsWith(MAILERS) && path.endsWith(".ts"))
    .flatMap(([path, text]) => [
      path.slice(MAILERS.length, -".ts".length),
      ...[...text.matchAll(/\.layout\(\s*["'](?:layouts\/)?([^"']+)["']/gu)].map(
        ([, name]) => name,
      ),
    ]);
  return new Set(layouts);
}

function viewScope(files: Record<string, string>, path: string): TseScope {
  const constant = (file: string, suffix: string) =>
    `(typeof import(${JSON.stringify(file)}))[${JSON.stringify(
      camelize(file.split("/").at(-1)!.slice(0, -".ts".length)) + suffix,
    )}]`;
  const dir = path.slice(VIEWS.length).split("/").slice(0, -1).join("/");
  const basename = path.split("/").at(-1)!.split(".")[0];
  const isLayout = dir.startsWith("layouts");
  const layout = `${dir}/${basename}`.slice("layouts/".length);
  const mailer = `${MAILERS}${dir}.ts`;
  const isMailerView = isLayout ? mailerLayouts(files).has(layout) : mailer in files;
  const view = [
    'import("@blazetrails/actionview").Base',
    `import(${JSON.stringify(ROUTES.replace(".d.ts", ".js"))}).${isMailerView ? "Mailer" : ""}ViewHelpers`,
    'Record<"alert" | "notice", unknown>',
  ];
  for (const file of Object.keys(files)) {
    if (/^\/app\/helpers\/.+-helper\.ts$/u.test(file)) view.push(constant(file, ""));
  }
  const own = isMailerView ? mailer : `/app/controllers/${dir}-controller.ts`;
  const controller = [
    ...(isLayout ? [] : [own]),
    ...(isMailerView ? [] : ["/app/controllers/application-controller.ts"]),
  ].find((file) => file in files);
  if (controller) {
    const instance = `InstanceType<${constant(controller, "")}>`;
    view.push(
      `Omit<${instance}, keyof import(${isMailerView ? '"@blazetrails/actionmailer").Base' : '"@blazetrails/actionpack").ActionController.Base'}>`,
      `Pick<${instance}, Extract<import("@blazetrails/actionview").ControllerDelegate | "request", keyof ${instance}>>`,
    );
  }
  if (!isLayout && controller !== own) {
    const keys = [`${dir}/${basename}`, dir];
    view.push(
      keys.reduceRight(
        (rest, key) =>
          `(import("@blazetrails/actionview").ViewAssigns extends { ${JSON.stringify(key)}: infer A } ? A : ${rest})`,
        "unknown",
      ),
    );
  }
  return { view: view.join(" & "), resolved: false };
}

const SCHEMA = "/db/schema.ts";
const MODELS = "/app/models/";

/** Each model and mailer, as `trails-tsc` checks it: a model's attribute, association and scope declarations written in from `db/schema.ts`, and a mailer's actions as class methods. */
const models = new Map<
  string,
  { source: string; context: string; text: string; deltas: readonly LineDelta[]; error?: string }
>();

const modules: Parameters<typeof modelTypes.collectImportedBaseDescendants>[2] = new Map();

function virtualizeModels(files: Record<string, string>, out: Record<string, string>): void {
  const sources = new Map<string, string>();
  for (const [path, text] of Object.entries(files)) {
    if ([MODELS, MAILERS].some((dir) => path.startsWith(dir)) && path.endsWith(".ts"))
      sources.set(path, text);
  }
  const {
    superKeys,
    modelRegistry: registry,
    mailerKeys,
  } = modelTypes.collectImportedBaseDescendants(ts, sources, modules);
  const schema = files[SCHEMA] ?? "";
  const context = [schema, macros.packages, ...superKeys.keys(), ...registry, ...mailerKeys].join(
    "\0",
  );
  let columns: ReturnType<typeof modelTypes.parseSchemaTs> | undefined;
  for (const [path, text] of sources) {
    let model = models.get(path);
    if (model?.source !== text || model.context !== context) {
      try {
        columns ??= schema ? modelTypes.parseSchemaTs(schema, SCHEMA) : {};
        const isModelClass = (cls: { name?: { text: string } }): boolean =>
          cls.name !== undefined && superKeys.has(`${path}#${cls.name.text}`);
        const isMailerClass = (cls: { name?: { text: string } }): boolean =>
          cls.name !== undefined && mailerKeys.has(`${path}#${cls.name.text}`);
        const { text: code, deltas } = modelTypes.virtualize(text, path, {
          isModelClass,
          isMailerClass,
          prependImports: modelTypes.resolveAutoImports(
            text,
            path,
            registry,
            { isModelClass },
            undefined,
            undefined,
            { root: "" },
          ),
          schemaColumnsByTable: columns,
          modelMacros: macros.registered,
        });
        model = { source: text, context, text: code, deltas };
      } catch (e) {
        const error = `trails-tsc could not read this file: ${e instanceof Error ? e.message : String(e)}`;
        model = { source: text, context, text, deltas: [], error };
      }
      models.set(path, model);
    }
    out[path] = model.text;
  }
  for (const key of models.keys()) if (!(key in files)) models.delete(key);
}

function virtualize(files: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith(".ts") || path === "/package.json") out[path] = text;
    if (!path.endsWith(".tse")) continue;
    let view = views.get(`${path}.ts`);
    const scope = viewScope(files, path);
    if (view?.source !== text || view.scope !== scope.view) {
      try {
        const { ts: code, mappings } = virtualizeTseWithDeltas(text, scope);
        out[`${path}.ts`] = code;
        view = { source: text, scope: scope.view, mappings };
      } catch {
        continue;
      }
      views.set(`${path}.ts`, view);
    } else out[`${path}.ts`] = app[`${path}.ts`]!;
  }
  for (const key of views.keys()) if (!(key in out)) views.delete(key);
  virtualizeModels(files, out);
  return out;
}

/**
 * The type errors in an app's `.ts` files and `.tse` views, as warnings: the
 * playground runs an app that does not type-check, as `tsx` would, and shows
 * them alongside. Syntax errors are left to the runtime, which stops the boot
 * on a syntax error in a `.ts` file and reports one in a view. A view is
 * checked as the module `trails-tsc` virtualizes it to.
 */
export async function typeProblems(
  declarationFiles: Record<string, string>,
  files: Record<string, string>,
  booted: BootedTypes = NOTHING_BOOTED,
): Promise<TypeProblem[]> {
  const routes = routesAugmentation(booted);
  if (routes !== routesText) {
    routesText = routes;
    versions.set(ROUTES, (versions.get(ROUTES) ?? 0) + 1);
  }
  declarations = declarationFiles;
  const next = virtualize(files);
  for (const [path, text] of Object.entries(next)) {
    if (app[path] !== text) versions.set(path, (versions.get(path) ?? 0) + 1);
  }
  app = next;
  config = readConfig(files);
  const roots = [...config.fileNames, ...views.keys()];
  const ls = languageService();
  const unread: TypeProblem[] = [...models]
    .filter(([, m]) => m.error !== undefined)
    .map(([path, m]) => ({ path, line: 1, column: 1, message: m.error!, severity: "warning" }));
  return unread.concat(
    roots.flatMap((path) =>
      ls.getSyntacticDiagnostics(path).length
        ? []
        : ls.getSemanticDiagnostics(path).flatMap((d) => {
            if (d.file?.fileName !== path) return [];
            const generated = d.file.getLineAndCharacterOfPosition(d.start ?? 0);
            const view = views.get(path);
            const model = models.get(path);
            const modelLine = model && modelTypes.remapLine(generated.line + 1, model.deltas);
            const at = view
              ? viewPosition(view.mappings, generated.line, generated.character)
              : model
                ? modelLine == null
                  ? null
                  : { line: modelLine - 1, character: generated.character }
                : generated;
            if (!at) return [];
            return {
              path: view ? path.slice(0, -3) : path,
              line: at.line + 1,
              column: at.character + 1,
              message: ts.flattenDiagnosticMessageText(d.messageText, " "),
              severity: "warning" as const,
            };
          }),
    ),
  );
}

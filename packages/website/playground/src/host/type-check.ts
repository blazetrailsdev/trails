import "./model-types/environment.ts";
import { virtualizeTseWithDeltas, type TseScope } from "@blazetrails/trails-tsc/plugins/tse";
import ts from "typescript-5";
import { camelize, singularize } from "@blazetrails/activesupport";
import type { LineDelta } from "@blazetrails/activerecord-cli/type-virtualization";
import { viewPosition, type Mapping } from "@blazetrails/browser-runtime/template-problems.ts";

/**
 * The model virtualizer, loaded once `./model-types/environment.ts` has given
 * ActiveSupport, which it imports, a filesystem: a static import would let the
 * bundler evaluate ActiveSupport's chunk first.
 */
const virtualizer = import("./model-types/virtualizer.ts");
let modelTypes: Awaited<typeof virtualizer>;

export type TypeProblem = {
  path: string;
  line: number;
  column: number;
  message: string;
  severity: "warning";
};

const TSCONFIG = "/tsconfig.json";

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

let service: ts.LanguageService | null = null;
let declarations: Record<string, string> = {};
let app: Record<string, string> = {};
const versions = new Map<string, number>();

function read(path: string): string | undefined {
  return path === IMPORT_META ? IMPORT_META_TEXT : (app[path] ?? declarations[path]);
}

function languageService(): ts.LanguageService {
  service ??= ts.createLanguageService(
    {
      getCompilationSettings: () => config.options,
      getScriptFileNames: () => [...config.fileNames, ...views.keys(), IMPORT_META],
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

function viewScope(files: Record<string, string>, path: string): TseScope {
  const constant = (file: string, suffix: string) =>
    `(typeof import(${JSON.stringify(file)}))[${JSON.stringify(
      file
        .split("/")
        .at(-1)!
        .slice(0, -".ts".length)
        .replace(/(?:^|-)(.)/gu, (_, c: string) => c.toUpperCase()) + suffix,
    )}]`;
  const view = ['import("@blazetrails/actionview").Base'];
  for (const file of Object.keys(files)) {
    if (/^\/app\/helpers\/.+-helper\.ts$/u.test(file)) view.push(constant(file, ""));
  }
  const dir = path.slice(VIEWS.length).split("/").slice(0, -1).join("/");
  const controller = [...(dir.startsWith("layouts") ? [] : [dir]), "application"]
    .map((name) => `/app/controllers/${name}-controller.ts`)
    .find((file) => file in files);
  if (controller) {
    view.push(
      `Omit<InstanceType<${constant(controller, "")}>, keyof import("@blazetrails/actionpack").ActionController.Base>`,
    );
  }
  return { view: view.join(" & "), resolved: false };
}

const SCHEMA = "/db/schema.ts";
const MODELS = "/app/models/";

/** Each model, as `trails-tsc` checks it: its attribute, association and scope declarations written in from `db/schema.ts`. */
const models = new Map<
  string,
  { source: string; context: string; text: string; deltas: readonly LineDelta[]; error?: string }
>();

const modules: Parameters<typeof modelTypes.collectImportedBaseDescendants>[2] = new Map();

function virtualizeModels(files: Record<string, string>, out: Record<string, string>): void {
  const sources = new Map<string, string>();
  for (const [path, text] of Object.entries(files)) {
    if (path.startsWith(MODELS) && path.endsWith(".ts")) sources.set(path, text);
  }
  const { modelKeys, modelRegistry: registry } = modelTypes.collectImportedBaseDescendants(
    ts,
    sources,
    modules,
  );
  const schema = files[SCHEMA] ?? "";
  const context = `${schema}\0${[...modelKeys].join("\0")}\0${[...registry].join("\0")}`;
  let columns: ReturnType<typeof modelTypes.parseSchemaTs> | undefined;
  for (const [path, text] of sources) {
    let model = models.get(path);
    if (model?.source !== text || model.context !== context) {
      try {
        columns ??= schema ? modelTypes.parseSchemaTs(schema, SCHEMA) : {};
        const isModelClass = (cls: { name?: { text: string } }): boolean =>
          cls.name !== undefined && modelKeys.has(`${path}#${cls.name.text}`);
        const { text: code, deltas } = modelTypes.virtualize(text, path, {
          isModelClass,
          prependImports: modelTypes.resolveAutoImports(text, path, registry, { isModelClass }),
          schemaColumnsByTable: columns,
        });
        model = { source: text, context, text: code, deltas };
      } catch (e) {
        const error = `trails-tsc could not read this model: ${e instanceof Error ? e.message : String(e)}`;
        model = { source: text, context, text, deltas: [], error };
      }
      models.set(path, model);
    }
    out[path] = model.text;
  }
  for (const key of models.keys()) if (!(key in files)) models.delete(key);
}

const ROUTES = "/config/routes.ts";
const CONTROLLERS = "/app/controllers/";

/**
 * The named routes `config/routes.ts` draws through `root`, `resources` and
 * `resource`, as the route set would name them: `resources("trails")` gives
 * `trails`, `trail`, `new_trail` and `edit_trail`, cut by `only` / `except`,
 * and a nested block prefixes its parent's member name.
 */
function routeNames(text: string): string[] {
  const names = new Set<string>();
  const strings = (node: ts.Expression | undefined): string[] | null =>
    node && ts.isArrayLiteralExpression(node)
      ? node.elements.filter(ts.isStringLiteral).map((e) => e.text)
      : null;
  const visit = (node: ts.Node, prefix: string): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
    ) {
      const method = node.expression.name.text;
      const [first, ...rest] = node.arguments;
      if (method === "root") names.add(`${prefix}root`);
      if ((method === "resources" || method === "resource") && first && ts.isStringLiteral(first)) {
        const options = rest.find(ts.isObjectLiteralExpression);
        const option = (key: string) =>
          strings(
            options?.properties
              .filter(ts.isPropertyAssignment)
              .find((p) => p.name.getText() === key)?.initializer,
          );
        const only = option("only");
        const except = option("except") ?? [];
        const has = (...actions: string[]) =>
          actions.some((a) => (only ?? [a]).includes(a) && !except.includes(a));
        const plural = method === "resources";
        const member = `${prefix}${plural ? singularize(first.text) : first.text}`;
        if (plural && has("index", "create")) names.add(`${prefix}${first.text}`);
        if (has("show", "update", "destroy", ...(plural ? [] : ["create"]))) names.add(member);
        if (has("new")) names.add(`new_${member}`);
        if (has("edit")) names.add(`edit_${member}`);
        const body = rest.find((a) => ts.isFunctionExpression(a) || ts.isArrowFunction(a));
        if (body) ts.forEachChild(body, (child) => visit(child, `${member}_`));
        return;
      }
    }
    ts.forEachChild(node, (child) => visit(child, prefix));
  };
  visit(ts.createSourceFile(ROUTES, text, ts.ScriptTarget.Latest, true), "");
  return [...names];
}

/**
 * A controller with the route helpers `config/routes.ts` defines merged into
 * each class it exports, as the route set's `url_helpers` module is included
 * into every controller. A helper some controller declares itself is left
 * to it, so a subclass's merge cannot conflict with its parent's declaration.
 */
function controllerClasses(text: string): { file: ts.SourceFile; classes: ts.ClassDeclaration[] } {
  const file = ts.createSourceFile("controller.ts", text, ts.ScriptTarget.Latest, true);
  const classes = file.statements.filter(
    (s): s is ts.ClassDeclaration =>
      ts.isClassDeclaration(s) &&
      s.name !== undefined &&
      (s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false),
  );
  return { file, classes };
}

function withRouteHelpers(text: string, helpers: readonly string[]): string {
  const merges = controllerClasses(text).classes.map(
    (cls) =>
      `export interface ${cls.name!.text} { ${helpers
        .map((name) => `${name}(...args: unknown[]): string;`)
        .join(" ")} }`,
  );
  return merges.length ? `${text}\n${merges.join("\n")}\n` : text;
}

function virtualize(files: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const declared = new Set<string>();
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith(CONTROLLERS) || !path.endsWith(".ts")) continue;
    const { file, classes } = controllerClasses(text);
    for (const cls of classes)
      for (const m of cls.members) if (m.name) declared.add(m.name.getText(file));
  }
  const helpers = routeNames(files[ROUTES] ?? "")
    .flatMap((name) => {
      const helper = camelize(name, false);
      return [`${helper}Path`, `${helper}Url`];
    })
    .filter((name) => !declared.has(name));
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith(".ts"))
      out[path] = path.startsWith(CONTROLLERS) ? withRouteHelpers(text, helpers) : text;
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
): Promise<TypeProblem[]> {
  modelTypes ??= await virtualizer;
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

import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import ts from "typescript-5";
import { createVirtualizedProgram, remapProgramDiagnostics } from "@blazetrails/tsc-core";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { modelsPlugins } from "./models-plugins.js";
import {
  TopLevel,
  camelize,
  chomp,
  dasherize,
  pluralize,
  underscore,
} from "@blazetrails/activesupport";
import {
  BLOCK_MARK,
  decodeLineMappings,
  generateSourceMap,
  parse,
} from "@blazetrails/tse-compiler";
import {
  chainLineMappings,
  tseHandlerScope,
  tseLookupTransformer,
  virtualizeHandler,
  virtualizeTseWithDeltas,
  parseLocalsSignature,
  localsParamType,
  type TseScope,
} from "./plugins/tse.js";

export interface BuildViewsOptions {
  cwd?: string;
  viewsDir?: string;
  outDir?: string;
  inPlace?: boolean;
  types?: boolean;
  check?: boolean;
  sourceFiles?: Map<string, ts.SourceFile | undefined>;
}

export interface BuildViewsResult {
  count: number;
  files: readonly string[];
  skipped: readonly string[];
  typeErrors: readonly string[];
}

export async function buildViews(opts: BuildViewsOptions = {}): Promise<BuildViewsResult> {
  const cwd = opts.cwd ?? process.cwd();
  const viewsDir = path.resolve(cwd, opts.viewsDir ?? "app/views");
  const outDir = path.resolve(cwd, opts.outDir ?? ".trails");
  const appViews = `${path.sep}app${path.sep}views${path.sep}`;
  const viewsRoot = `${viewsDir}${path.sep}`;
  const appViewsAt = viewsRoot.lastIndexOf(appViews);
  const besideTemplates = opts.inPlace && appViewsAt === -1;
  const outViews = besideTemplates
    ? viewsDir
    : opts.inPlace
      ? path.join(
          viewsRoot.slice(0, appViewsAt),
          ".trails/views",
          viewsRoot.slice(appViewsAt + appViews.length),
        )
      : path.join(outDir, "views");
  const { Template } = await import("@blazetrails/actionview");
  const root = TopLevel.Trails?.application?.config.root;
  const isLoaded =
    root != null &&
    (await exists(`${root}`)) &&
    (await fs.realpath(cwd)) === (await fs.realpath(`${root}`));
  const named = (error: unknown): never => {
    if (error instanceof ReferenceError) {
      const [, module] =
        /(?:\(|at |file:\/\/)(\/[^\s()?]+?)(?:\?[^\s():]*)?:\d+:\d+/u.exec(error.stack ?? "") ?? [];
      if (module) error.message = `${path.relative(cwd, module)}: ${error.message}`;
    }
    throw error;
  };
  for (const ext of isLoaded ? [] : ["ts", "js"]) {
    const application = path.join(cwd, `config/application.${ext}`);
    if (await exists(application)) {
      await import(getPath().pathToFileURL!(application).href).catch(named);
      break;
    }
  }
  const application = TopLevel.Trails?.application;
  if (application && !application.isInitialized())
    await initializeForBuild(application).catch(named);
  if (application?.isInitialized()) {
    await Promise.resolve()
      .then(() => application.reloadRoutesUnlessLoaded())
      .catch(named);
  } else if (application) {
    for (const ext of ["ts", "js"]) {
      const routes = path.join(cwd, `config/routes.${ext}`);
      if (await exists(routes)) {
        await rbFLoad(routes).catch(named);
        break;
      }
    }
  }
  const { files, skipped } = await walkTemplates(
    viewsDir,
    besideTemplates ? hasRegisteredHandler(Template) : await templateMatcher(),
  );
  const build: Build = { opts, cwd, viewsDir, outDir, besideTemplates, files, skipped };
  const sources = new Map<string, string>();
  if (besideTemplates) return compileViews(build, outViews, sources);
  await prepareOutViews(cwd, outDir, outViews);
  const stage = await fs.mkdtemp(path.join(path.dirname(outViews), ".views-"));
  try {
    const result = await compileViews(build, stage, sources);
    await publishViews(viewsDir, stage, outViews, sources);
    return result;
  } catch (error) {
    if ((await changedSince(viewsDir, sources)).size === 0) {
      for (const file of await emittedFiles(outViews)) {
        await fs.rm(path.join(outViews, file), { force: true });
      }
    }
    throw error;
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}

interface Build {
  opts: BuildViewsOptions;
  cwd: string;
  viewsDir: string;
  outDir: string;
  besideTemplates: boolean | undefined;
  files: string[];
  skipped: string[];
}

/** @noRailsEquivalent PERMANENT */
export async function initializeForBuild(
  application: NonNullable<NonNullable<typeof TopLevel.Trails>["application"]>,
): Promise<void> {
  const config = (application.config ?? {}) as { activeRecord?: { warmSchemaCache: boolean } };
  if ("activeRecord" in config) config.activeRecord!.warmSchemaCache = false;
  await application.initializeBang();
}

async function compileViews(
  { opts, cwd, viewsDir, outDir, besideTemplates, files, skipped }: Build,
  outViews: string,
  sources: Map<string, string>,
): Promise<BuildViewsResult> {
  const { PathParser, TseHandler, UnboundTemplate, WrongEncodingError } =
    await import("@blazetrails/actionview");
  const pathParser = new PathParser();
  const registryMap = new Map<string, string[]>();
  const appDir = path.dirname(viewsDir);
  const helpers = await allHelpersFromPath(path.join(appDir, "helpers"));
  const controllers = await allControllers(path.join(appDir, "controllers"));
  const mailers = await allMailers(path.join(appDir, "mailers"));
  const declarations = await packageDeclarations(cwd);
  const packaged = declarations.length > 0 ? packagedScope(viewsDir) : undefined;
  const mappings = await deviseMappings();
  const views: ViewShim[] = [];
  const handled: HandlerShim[] = [];
  for (const rel of files) {
    const source = await fs.readFile(path.join(viewsDir, rel), "utf8");
    sources.set(rel, source);
    const outBase = path.join(outViews, rel);
    const parsed = pathParser.parse(rel);
    const template = new UnboundTemplate(source, path.join(viewsDir, rel), {
      details: parsed.details,
      virtualPath: parsed.path.virtual,
    }).bindLocals([]);
    await fs.mkdir(path.dirname(outBase), { recursive: true });
    if (!(template.handler instanceof TseHandler)) {
      const code = template.handler.call(template, source);
      if (/\p{Surrogate}/u.test(code)) throw new WrongEncodingError(code, Encoding.defaultInternal);
      if (rel.endsWith(".jbuilder")) {
        views.push({
          rel,
          src: source,
          outBase,
          code,
          handlerScope: {},
          strictLocals: false,
          typesAnnotation: null,
          resolved: false,
          ...(await templateScope(
            appDir,
            rel,
            path.dirname(outBase),
            helpers,
            controllers,
            mailers,
            packaged,
            mappings,
          )),
        });
        await writeShim(views[views.length - 1], viewsDir);
        continue;
      }
      const shim = { rel, src: source, outBase };
      handled.push(shim);
      await writeHandlerShim(shim, code, viewsDir);
      continue;
    }
    const src = template.handler.stripTrailingNewlines ? chomp(source) : source;
    const ast = locatingErrors(rel, () => parse(src));
    ast.typesAnnotation &&= absoluteImports(
      ast.typesAnnotation,
      path.dirname(path.join(viewsDir, rel)),
    );
    views.push({
      rel,
      src,
      outBase,
      handlerScope: tseHandlerScope({
        handler: template.handler,
        format: template.format,
        get type() {
          return template.type;
        },
      }),
      strictLocals: ast.localsSignature !== null,
      typesAnnotation: ast.typesAnnotation,
      resolved: false,
      ...(await templateScope(
        appDir,
        rel,
        path.dirname(outBase),
        helpers,
        controllers,
        mailers,
        packaged,
        mappings,
      )),
    });
    await writeShim(views[views.length - 1], viewsDir);
    const registryKey = partialRegistryKey(rel);
    if (registryKey !== null && ast.localsSignature !== null) {
      const locals = locatingErrors(rel, () =>
        parseLocalsSignature(ast.localsSignature!, ast.localsLine),
      );
      const existing = registryMap.get(registryKey) ?? [];
      registryMap.set(registryKey, [
        ...existing,
        relocateImports(localsParamType(ast, locals), outDir),
      ]);
    }
  }
  let typeErrors: string[] = [];
  const classes = await engineClasses(cwd, cachingHost(outViews, opts.sourceFiles));
  let routesAugmentation = emitRoutesAugmentation(outDir, classes, mappings, []);
  const shimPaths = [...views, ...handled].map((v) => v.outBase + ".ts");
  if (shimPaths.length > 0 || (mappings.length > 0 && controllers.length > 0)) {
    const augmentationFile = path.join(outDir, "routes-augmentation.d.ts");
    const host = cachingHost(outViews, opts.sourceFiles);
    const helperFiles = helpers.map((file) => path.join(appDir, "helpers", file));
    const roots = [
      ...shimPaths,
      ...controllers.map((c) => c.file),
      ...mailers.classes.map((m) => m.file),
      ...helperFiles,
      ...declarations,
    ];
    const plugins = await modelsPlugins(cwd);
    let program = createVirtualizedProgram({
      rootNames: controllers.map((c) => c.file),
      options: EMIT_OPTIONS,
      plugins,
      host,
    });
    const groups = deviseGroups(program, controllers, mappings);
    routesAugmentation = emitRoutesAugmentation(outDir, classes, mappings, groups);
    const augmentation = ts.createSourceFile(
      augmentationFile,
      routesAugmentation,
      ts.ScriptTarget.ESNext,
      true,
    );
    const getSourceFile = host.getSourceFile;
    host.getSourceFile = (fileName, ...rest) =>
      path.resolve(fileName) === augmentationFile ? augmentation : getSourceFile(fileName, ...rest);
    roots.push(augmentationFile);
    program = createVirtualizedProgram({
      rootNames: roots,
      options: EMIT_OPTIONS,
      plugins,
      host,
      oldProgram: program,
    });
    for (
      let pass = 0;
      pass <= views.length && bindCheckedTypes(views, controllers, helperFiles, program, mappings);
      pass++
    ) {
      for (const view of views) await writeShim(view, viewsDir);
      program = createVirtualizedProgram({
        rootNames: roots,
        options: EMIT_OPTIONS,
        plugins,
        host,
        oldProgram: program,
      });
    }
    if (opts.check) typeErrors = viewTypeErrors(program, [...views, ...handled], cwd, viewsDir);
    emitViews(program, host, outViews);
    for (const view of [...views, ...handled]) await chainSourceMap(view, viewsDir);
  }
  const registryEntries = Array.from(registryMap, ([key, types]) => ({
    key,
    localsType: types.length === 1 ? types[0] : types.map((t) => `(${t})`).join(" & "),
  }));
  const keepTypes = opts.types === true && !besideTemplates;
  if (opts.inPlace) {
    for (const view of [...views, ...handled]) {
      for (const ext of keepTypes ? [] : [".ts", ".ts.map", ".d.ts", ".d.ts.map"]) {
        await fs.rm(view.outBase + ext, { force: true });
      }
      if (besideTemplates) continue;
      for (const ext of [".js", ".js.map"]) {
        await fs.rm(path.join(viewsDir, view.rel) + ext, { force: true });
      }
    }
    if (!keepTypes) return { count: files.length, files, skipped, typeErrors };
  }
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(
    path.join(outDir, "template-registry-augmentation.d.ts"),
    emitRegistryAugmentation(registryEntries),
  );
  await fs.writeFile(path.join(outDir, "routes-augmentation.d.ts"), routesAugmentation);
  return { count: files.length, files, skipped, typeErrors };
}

async function changedSince(
  viewsDir: string,
  sources: ReadonlyMap<string, string>,
): Promise<Set<string>> {
  const changed = new Set<string>();
  for (const [rel, source] of sources) {
    const current = await fs.readFile(path.join(viewsDir, rel), "utf8").catch(() => null);
    if (current !== source) changed.add(rel);
  }
  return changed;
}

async function emittedFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));
}

async function publishViews(
  viewsDir: string,
  stage: string,
  outViews: string,
  sources: ReadonlyMap<string, string>,
): Promise<void> {
  const changed = await changedSince(viewsDir, sources);
  const templateOf = (file: string): string =>
    file
      .replace(/(?:\.d)?\.[jt]s(?:\.map)?$/u, "")
      .split(path.sep)
      .join("/");
  const emitted = new Set(await emittedFiles(stage));
  let published: string | null = null;
  for (const file of emitted) {
    const target = path.join(outViews, file);
    if (changed.has(templateOf(file)) && (await exists(target))) continue;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.rename(path.join(stage, file), target);
    published = target;
  }
  if (published !== null) await fs.utimes(published, new Date(), new Date());
  for (const file of await emittedFiles(outViews)) {
    const template = templateOf(file);
    if (emitted.has(file) || changed.has(template)) continue;
    if (sources.has(template) || !(await exists(path.join(viewsDir, template))))
      await fs.rm(path.join(outViews, file), { force: true });
  }
}

async function prepareOutViews(cwd: string, outDir: string, outViews: string): Promise<void> {
  const lexicalRel = path.relative(cwd, outViews);
  if (lexicalRel === "" || lexicalRel.startsWith("..") || path.isAbsolute(lexicalRel)) {
    throw new Error(
      `refusing to build into ${JSON.stringify(outViews)} — outDir must resolve under cwd ${JSON.stringify(cwd)}`,
    );
  }
  const realCwd = await fs.realpath(cwd);
  const realOutAncestor = await fs.realpath(await deepestExisting(outViews));
  const realRel = path.relative(realCwd, realOutAncestor);
  if (realRel !== "" && (realRel.startsWith("..") || path.isAbsolute(realRel))) {
    throw new Error(
      `refusing to build into ${JSON.stringify(outViews)} — resolved path ${JSON.stringify(realOutAncestor)} is outside cwd ${JSON.stringify(realCwd)} (symlink escape)`,
    );
  }
  await fs.rm(path.join(outDir, "views-manifest.ts"), { force: true });
  await fs.mkdir(outViews, { recursive: true });
}

async function exists(p: string): Promise<boolean> {
  return (await fs.stat(p).catch(() => null)) !== null;
}

async function deepestExisting(p: string): Promise<string> {
  let cur = path.resolve(p);
  while (!(await exists(cur))) {
    const parent = path.dirname(cur);
    if (parent === cur) return cur;
    cur = parent;
  }
  return cur;
}

function hasRegisteredHandler(
  Template: typeof import("@blazetrails/actionview").Template,
): (name: string) => boolean {
  const extensions = Template.templateHandlerExtensions();
  return (name) => extensions.includes(path.extname(name).slice(1));
}

export async function templateMatcher(): Promise<(name: string) => boolean> {
  const { PathParser, Template } = await import("@blazetrails/actionview");
  const isHandled = hasRegisteredHandler(Template);
  const pathParser = new PathParser();
  return (name) => {
    const file = path.basename(name);
    if (isHandled(file)) return true;
    if (file.startsWith(".") || isHandled(file.replace(/\.js$/u, ""))) return false;
    return pathParser.parse(file).details.format != null;
  };
}

async function walkTemplates(
  dir: string,
  isTemplate: (name: string) => boolean,
): Promise<{ files: string[]; skipped: string[] }> {
  if (!(await exists(dir))) return { files: [], skipped: [] };
  const files: string[] = [];
  const skipped: string[] = [];
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  for (const e of entries) {
    if (!e.isFile()) continue;
    const parent =
      (e as Dirent & { parentPath?: string }).parentPath ??
      (e as Dirent & { path?: string }).path ??
      dir;
    const rel = path.relative(dir, path.join(parent, e.name)).split(path.sep).join("/");
    if (isTemplate(e.name)) files.push(rel);
    else if (!e.name.startsWith(".") && !/\.(?:js|ts)(?:\.map)?$/u.test(e.name)) skipped.push(rel);
  }
  return { files: files.sort(), skipped: skipped.sort() };
}

async function allHelpersFromPath(helpersDir: string): Promise<string[]> {
  if (!(await exists(helpersDir))) return [];
  const names = (await fs.readdir(helpersDir, { recursive: true, encoding: "utf8" }))
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /[-_]helper\.ts$/u.test(file));
  return names.sort();
}

interface Controller {
  file: string;
  name: string;
  path: string;
  helpers?: Array<[string, string]>;
}

interface Mailers {
  classes: Controller[];
  paths: string[];
  layouts: string[];
}

async function allMailers(mailersDir: string): Promise<Mailers> {
  const mailers: Mailers = { classes: [], paths: [], layouts: [] };
  if (!(await exists(mailersDir))) return mailers;
  const classes = new Map<
    string,
    { file: string; dir: string; superclass: string; layouts: string[] }
  >();
  const framework = new Set<string>();
  for (const file of await fs.readdir(mailersDir, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts")) continue;
    const source = ts.createSourceFile(
      file,
      await fs.readFile(path.join(mailersDir, file), "utf8"),
      ts.ScriptTarget.Latest,
    );
    for (const statement of source.statements) {
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === "@blazetrails/actionmailer"
      ) {
        const bindings = statement.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const e of bindings.elements) {
            const imported = (e.propertyName ?? e.name).text;
            if (imported === "Base") framework.add(e.name.text);
            else if (imported === "ActionMailer") framework.add(`${e.name.text}.Base`);
          }
        } else if (bindings) framework.add(`${bindings.name.text}.Base`);
      }
      if (!ts.isClassDeclaration(statement) || statement.name === undefined) continue;
      const superclass = statement.heritageClauses?.find(
        (h) => h.token === ts.SyntaxKind.ExtendsKeyword,
      )?.types[0]?.expression;
      if (superclass === undefined) continue;
      const layouts: string[] = [];
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "layout" &&
          node.arguments[0] !== undefined &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          layouts.push(node.arguments[0].text.replace(/^layouts\//u, ""));
        }
        ts.forEachChild(node, visit);
      };
      ts.forEachChild(statement, visit);
      const dir = path.posix.dirname(file.split(path.sep).join("/"));
      classes.set(statement.name.text, {
        file: path.join(mailersDir, file),
        dir,
        superclass: superclass.getText(source),
        layouts,
      });
    }
  }
  const isMailer = (name: string, seen = new Set<string>()): boolean => {
    if (framework.has(name)) return true;
    const klass = classes.get(name);
    if (klass === undefined || seen.has(name)) return false;
    seen.add(name);
    return isMailer(klass.superclass, seen);
  };
  for (const [name, { file, dir, superclass, layouts }] of classes) {
    if (!isMailer(superclass)) continue;
    const mailerPath = dasherize(underscore(name));
    const controllerPath = dir === "." ? mailerPath : `${dir}/${mailerPath}`;
    mailers.classes.push({ file, name, path: controllerPath });
    mailers.paths.push(controllerPath);
    mailers.layouts.push(controllerPath);
    mailers.layouts.push(...layouts);
  }
  return mailers;
}

function isMailerView(rel: string, layout: string | undefined, mailers: Mailers): boolean {
  if (layout !== undefined) return mailers.layouts.includes(layout);
  return mailers.paths.includes(path.posix.dirname(rel));
}

async function allControllers(controllersDir: string): Promise<Controller[]> {
  if (!(await exists(controllersDir))) return [];
  const files = (await fs.readdir(controllersDir, { recursive: true, encoding: "utf8" }))
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => file.endsWith("-controller.ts"))
    .sort();
  return await Promise.all(
    files.map(async (file) => {
      const controllerPath = underscore(file.slice(0, -"-controller.ts".length));
      const absolute = path.join(controllersDir, file);
      return {
        file: absolute,
        name: `${constantName(controllerPath)}Controller`,
        path: controllerPath,
        helpers: helperModules(absolute, await fs.readFile(absolute, "utf8")),
      };
    }),
  );
}

function helperModules(file: string, text: string): Array<[string, string]> {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const imports = new Map<string, [string, string]>();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.startsWith(".")
    ) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const target = path.resolve(path.dirname(file), statement.moduleSpecifier.text);
    for (const e of bindings.elements) {
      imports.set(e.name.text, [target, (e.propertyName ?? e.name).text]);
    }
  }
  const helpers: Array<[string, string]> = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "helper"
    ) {
      for (const arg of node.arguments) {
        const imported = ts.isIdentifier(arg) ? imports.get(arg.text) : undefined;
        if (imported) helpers.push(imported);
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return helpers;
}

function importPath(fromDir: string, file: string): string {
  const rel = path.relative(fromDir, file).split(path.sep).join("/").replace(/\.ts$/u, ".js");
  return JSON.stringify(rel.startsWith(".") ? rel : `./${rel}`);
}

function constantName(path_: string): string {
  return camelize(underscore(path_)).split("::").at(-1)!;
}

interface HandlerShim {
  rel: string;
  src: string;
  outBase: string;
}

interface ViewShim extends HandlerShim {
  code?: string;
  handlerScope: Partial<TseScope>;
  strictLocals: boolean;
  typesAnnotation: string | null;
  resolved: boolean;
  model?: { file: string; klass: string };
  view: string[];
  assigns: string;
  locals: Map<string, Set<string>>;
  base: { view: string[]; locals: Map<string, Set<string>> };
  controller?: Controller;
  layout?: string;
}

function locatingErrors<T>(rel: string, compile: () => T): T {
  try {
    return compile();
  } catch (error) {
    const { srcLine, srcCol = 0 } = error as { srcLine?: number; srcCol?: number };
    if (error instanceof Error && srcLine !== undefined) {
      error.message = `${rel}:${srcLine + 1}:${srcCol + 1}: ${error.message}`;
    }
    throw error;
  }
}

async function writeShim(shim: ViewShim, viewsDir: string): Promise<void> {
  const shimDir = path.dirname(shim.outBase);
  const locals = [...shim.locals].map(([name, types]) => `${name}: ${[...types].join(" | ")}`);
  const scope: TseScope = {
    view: relocateImports(shim.view.join(" & "), shimDir),
    assigns: relocateImports(shim.assigns, shimDir),
    typesAnnotation: shim.typesAnnotation && relocateImports(shim.typesAnnotation, shimDir),
    locals: relocateImports(
      shim.typesAnnotation ?? (locals.length === 0 ? "{}" : `{ ${locals.join("; ")} }`),
      shimDir,
    ),
    resolved: shim.resolved,
    ...shim.handlerScope,
  };
  const { ts: code, mappings } = locatingErrors(shim.rel, () =>
    shim.code === undefined
      ? virtualizeTseWithDeltas(shim.src, scope)
      : virtualizeHandler(shim.code, shim.src, scope, ["@blazetrails/jbuilder/jbuilder-template"]),
  );
  const base = path.basename(shim.rel);
  await fs.writeFile(shim.outBase + ".ts", code + `//# sourceMappingURL=${base}.ts.map\n`);
  const sourceFileName = path
    .relative(shimDir, path.join(viewsDir, shim.rel))
    .split(path.sep)
    .join("/");
  const map = generateSourceMap(`${base}.ts`, sourceFileName, shim.src, mappings);
  await fs.writeFile(shim.outBase + ".ts.map", JSON.stringify(map));
}

async function writeHandlerShim(shim: HandlerShim, code: string, viewsDir: string): Promise<void> {
  const { ts: text, mappings } = virtualizeHandler(code, shim.src);
  const base = path.basename(shim.rel);
  await fs.writeFile(shim.outBase + ".ts", text + `//# sourceMappingURL=${base}.ts.map\n`);
  const sourceFileName = path
    .relative(path.dirname(shim.outBase), path.join(viewsDir, shim.rel))
    .split(path.sep)
    .join("/");
  const map = generateSourceMap(`${base}.ts`, sourceFileName, shim.src, mappings);
  await fs.writeFile(shim.outBase + ".ts.map", JSON.stringify(map));
}

async function chainSourceMap(shim: HandlerShim, viewsDir: string): Promise<void> {
  const jsMap = JSON.parse(await fs.readFile(shim.outBase + ".js.map", "utf8")) as {
    mappings: string;
  };
  const tsMap = JSON.parse(await fs.readFile(shim.outBase + ".ts.map", "utf8")) as {
    mappings: string;
  };
  const mappings = chainLineMappings(
    decodeLineMappings(jsMap.mappings),
    decodeLineMappings(tsMap.mappings),
  );
  const shimDir = path.dirname(shim.outBase);
  const sourceFileName = path
    .relative(shimDir, path.join(viewsDir, shim.rel))
    .split(path.sep)
    .join("/");
  const base = path.basename(shim.rel);
  const map = generateSourceMap(`${base}.js`, sourceFileName, shim.src, mappings);
  await fs.writeFile(shim.outBase + ".js.map", JSON.stringify(map));
  const js = await fs.readFile(shim.outBase + ".js", "utf8");
  await fs.writeFile(
    shim.outBase + ".js",
    `${js.replace(/^\/\/# sourceMappingURL=.*\n?/gmu, "")}//# sourceMappingURL=${base}.js.map\n`,
  );
}

function absoluteImports(typeText: string, sourceDir: string): string {
  return typeText.replace(
    /import\((["'])(\.{1,2}\/[^"']+)\1\)/gu,
    (_whole, _quote, target: string) =>
      `import("${path.resolve(sourceDir, target).replace(/\.js$/u, "")}")`,
  );
}

function relocateImports(typeText: string, shimDir: string): string {
  return typeText.replace(/import\("([^"]+)"\)/gu, (whole, target: string) =>
    path.isAbsolute(target)
      ? `import(${importPath(shimDir, target.replace(/(\.ts)?$/u, ".ts"))})`
      : whole,
  );
}

const EMIT_OPTIONS: ts.CompilerOptions = {
  declaration: true,
  declarationMap: true,
  sourceMap: true,
  skipLibCheck: true,
  strict: true,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ESNext,
};

function cachingHost(
  outViews: string,
  parsed = new Map<string, ts.SourceFile | undefined>(),
): ts.CompilerHost {
  const host = ts.createCompilerHost(EMIT_OPTIONS, true);
  host.getCurrentDirectory = () => process.cwd();
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, ...rest) => {
    if (path.resolve(fileName).startsWith(outViews + path.sep))
      return getSourceFile(fileName, ...rest);
    if (!parsed.has(fileName)) parsed.set(fileName, getSourceFile(fileName, ...rest));
    return parsed.get(fileName);
  };
  return host;
}

function bindCheckedTypes(
  views: ViewShim[],
  controllers: readonly Controller[],
  helperFiles: readonly string[],
  program: ts.Program,
  mappings: readonly DeviseMapping[],
): boolean {
  const checker = program.getTypeChecker();
  const typeText = (type: ts.Type): string => checker.typeToString(type, undefined, FULL_TYPE);
  const baseText = (type: ts.Type): string => typeText(checker.getBaseTypeOfLiteralType(type));
  const before = views.map(scopeSignature);
  const partials = new Map<string, ViewShim[]>();
  const renders = new Map<ViewShim, { calls: number; keys: Map<string, number> }>();
  const sited = new Set<string>();
  const unresolved = new Set<ViewShim>();
  let unknownTarget = false;
  let unknownTemplate = false;
  for (const view of views) {
    view.view = [...view.base.view];
    view.locals = new Map([...view.base.locals].map(([k, v]) => [k, new Set(v)]));
    view.resolved = true;
    const key = partialRegistryKey(view.rel);
    if (key !== null && !view.strictLocals) partials.set(key, [...(partials.get(key) ?? []), view]);
  }
  const modelPartial = (type: ts.Type): ViewShim[] => {
    if (type.isIntersection()) {
      const found = type.types.map(modelPartial).find((views) => views.length > 0);
      return found ?? [];
    }
    const symbol = type.getSymbol();
    const file = symbol?.declarations?.[0]?.getSourceFile().fileName;
    if (symbol === undefined || file === undefined) return [];
    return [...partials.values()]
      .flat()
      .filter(
        (p) => p.model?.klass === symbol.name && path.resolve(p.model.file) === path.resolve(file),
      );
  };
  const objectTypes = (type: ts.Type): ts.Type[] => {
    if ((type.flags & ts.TypeFlags.Unknown) !== 0) return [type];
    const nonNull = checker.getNonNullableType(type);
    if (nonNull.isUnion()) return nonNull.types.flatMap(objectTypes);
    if (checker.isArrayType(nonNull)) {
      return checker.getTypeArguments(nonNull as ts.TypeReference).flatMap(objectTypes);
    }
    return [nonNull];
  };
  const withSpreads = (arg: ts.Expression): ts.Expression[] => {
    if (ts.isParenthesizedExpression(arg)) return withSpreads(arg.expression);
    if (ts.isConditionalExpression(arg)) {
      return [...withSpreads(arg.whenTrue), ...withSpreads(arg.whenFalse)];
    }
    if (ts.isBinaryExpression(arg)) {
      const { left, right, operatorToken } = arg;
      const { AmpersandAmpersandToken, BarBarToken, QuestionQuestionToken } = ts.SyntaxKind;
      if (operatorToken.kind === AmpersandAmpersandToken) return withSpreads(right);
      if ([BarBarToken, QuestionQuestionToken].some((kind) => kind === operatorToken.kind))
        return [...withSpreads(left), ...withSpreads(right)];
    }
    if (!ts.isObjectLiteralExpression(arg)) return [arg];
    if (arg.properties.length === 0) return [];
    const partial = checker.getTypeAtLocation(arg).getProperty("partial");
    if (partial && (partial.flags & ts.SymbolFlags.Optional) === 0) return [arg];
    const spreads = arg.properties.filter(ts.isSpreadAssignment);
    return [arg, ...spreads.flatMap((spread) => withSpreads(spread.expression))];
  };
  const passesTemplateLocals = (...args: (ts.Expression | undefined)[]): boolean =>
    args
      .filter((arg) => arg !== undefined)
      .flatMap((arg) => withSpreads(arg))
      .flatMap((arg) => objectTypes(checker.getTypeAtLocation(arg)))
      .some((each) => {
        const partial = each.getProperty("partial");
        if (partial && (partial.flags & ts.SymbolFlags.Optional) === 0) return false;
        return (
          (each.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 ||
          (checker.isTypeAssignableTo(each, checker.getNonPrimitiveType()) &&
            checker.getPropertiesOfType(checker.getApparentType(each)).length === 0) ||
          each.getStringIndexType() !== undefined ||
          each.getProperty("locals") !== undefined
        );
      });
  const renderedBy = new Map<ViewShim, Set<Controller>>();
  const renderedIn = new Map<ViewShim, Set<ViewShim>>();
  const sources: {
    file: string;
    prefix?: string;
    inController: boolean;
    controller?: Controller;
    view?: ViewShim;
    format?: string;
  }[] = [
    ...views.map((v) => ({
      file: v.outBase + ".ts",
      prefix: path.posix.dirname(v.rel),
      inController: false,
      view: v,
      format: templateFormat(v.rel),
    })),
    ...controllers.map((c) => ({
      file: c.file,
      prefix: dasherize(c.path),
      inController: true,
      controller: c,
    })),
    ...helperFiles.map((file) => ({ file, inController: false })),
  ];
  for (const { file, prefix, inController, controller, view, format } of sources) {
    const sf = program.getSourceFile(file);
    if (sf === undefined) continue;
    const named = (key: string | null, name: string): boolean =>
      name.includes("/") || prefix === undefined
        ? key === name || (prefix === undefined && key?.endsWith(`/${name}`) === true)
        : key === `${prefix}/${name}`;
    const visit = (node: ts.Node): void => {
      const site = ts.isCallExpression(node) ? renderSite(node, inController) : undefined;
      const targets: ViewShim[] = [];
      const bound = new Map<string, string>();
      const boundFor = new Map<ViewShim, Map<string, string>>();
      let untyped = false;
      if (site === "unknown") {
        unknownTarget = true;
        const [options] = (node as ts.CallExpression).arguments;
        if (inController && passesTemplateLocals(options)) unknownTemplate = true;
      } else if (site !== undefined && "assigns" in site) {
        if (controller !== undefined) {
          for (const v of views.filter((v) =>
            named(v.rel.replace(/\.[^/]*$/u, ""), site.assigns),
          )) {
            renderedBy.set(v, (renderedBy.get(v) ?? new Set()).add(controller));
          }
        }
      } else if (site !== undefined && "template" in site) {
        const { template } = site;
        if (template === undefined) unknownTemplate = true;
        else targets.push(...views.filter((v) => named(v.rel.replace(/\.[^/]*$/u, ""), template)));
        untyped = site.untyped === true;
      } else if (site !== undefined && "object" in site) {
        if (inController && passesTemplateLocals(site.object, site.locals)) unknownTemplate = true;
        for (const type of objectTypes(checker.getTypeAtLocation(site.object))) {
          const reached = modelPartial(type);
          if (reached.length === 0) unknownTarget = true;
          else {
            targets.push(...reached);
            for (const partial of reached) {
              const name = localVariable({ name: partial.rel.replace(/\.[^/]*$/u, "") })!;
              const own = boundFor.get(partial) ?? new Map<string, string>();
              const prior = own.get(name);
              own.set(name, prior === undefined ? baseText(type) : `${prior} | ${baseText(type)}`);
              boundFor.set(partial, own);
            }
          }
        }
      } else if (site !== undefined) {
        targets.push(...[...partials].flatMap(([key, p]) => (named(key, site.name) ? p : [])));
        const { options } = site;
        const as = options && option(options, "as");
        const variable = as ? (ts.isStringLiteral(as) ? as.text : undefined) : localVariable(site);
        const object = options && option(options, "object");
        const collection = site.collection ?? (options && option(options, "collection"));
        const each =
          collection && elementType(checker, checker.getTypeAtLocation(collection), collection);
        if (options && (variable === undefined || (collection && each === undefined))) {
          untyped = true;
        } else if (collection) {
          bound.set(variable!, baseText(each!));
          bound.set(`${variable}Counter`, "number");
          bound.set(`${variable}Iteration`, 'import("@blazetrails/actionview").PartialIteration');
        } else if (object) bound.set(variable!, baseText(checker.getTypeAtLocation(object)));
        if (site.broadcaster) {
          const seen = checker.getTypeAtLocation(site.broadcaster);
          const type = seen.isTypeParameter()
            ? (checker.getBaseConstraintOfType(seen) ?? seen)
            : seen;
          const klass = type.getSymbol()?.getName();
          if (klass && checker.getPropertyOfType(type, "toPartialPath")) {
            bound.set(localVariable({ name: underscore(klass) })!, baseText(type));
          }
        }
      }
      const locals =
        site === undefined || site === "unknown" || "assigns" in site ? undefined : site.locals;
      const except =
        site !== undefined && site !== "unknown" && "except" in site ? site.except : undefined;
      for (const target of targets) {
        const targetFormat = templateFormat(target.rel);
        if (
          format !== undefined &&
          targetFormat !== undefined &&
          targetFormat !== format &&
          !(format === "turbo_stream" && targetFormat === "html")
        ) {
          continue;
        }
        if (controller !== undefined) {
          renderedBy.set(target, (renderedBy.get(target) ?? new Set()).add(controller));
        }
        if (view !== undefined) {
          renderedIn.set(target, (renderedIn.get(target) ?? new Set()).add(view));
        }
        if (target.strictLocals) continue;
        if (untyped) unresolved.add(target);
        const seen = renders.get(target) ?? { calls: 0, keys: new Map<string, number>() };
        renders.set(target, seen);
        const hash = locals && checker.getTypeAtLocation(locals);
        if (hash && hash.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) unresolved.add(target);
        for (const each of hash === undefined
          ? [undefined]
          : hash.isUnion()
            ? hash.types
            : [hash]) {
          seen.calls++;
          const passed = new Map(
            [...(boundFor.get(target) ?? bound)].map(([name, type]) => [
              name,
              { type, optional: false },
            ]),
          );
          if (
            except !== undefined &&
            locals !== undefined &&
            !ts.isObjectLiteralExpression(locals) &&
            ["collection", "as", "object"].some((key) => each?.getProperty(key) !== undefined)
          ) {
            unresolved.add(target);
          }
          for (const prop of each ? checker.getPropertiesOfType(each) : []) {
            if (except?.includes(prop.name)) continue;
            const type = checker.getTypeOfSymbolAtLocation(prop, locals!);
            passed.set(prop.name, {
              type: typeText(checker.getBaseTypeOfLiteralType(type)),
              optional: (prop.flags & ts.SymbolFlags.Optional) !== 0,
            });
          }
          for (const [name, { type, optional }] of passed) {
            const key = `${target.rel}\0${name}`;
            const types =
              sited.has(key) || !target.base.locals.has(name)
                ? (target.locals.get(name) ?? new Set<string>())
                : new Set<string>();
            sited.add(key);
            target.locals.set(name, types.add(type));
            if (!optional) seen.keys.set(name, (seen.keys.get(name) ?? 0) + 1);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  const members = new Map<Controller, Map<string, string>>();
  const layouts = new Map<Controller, Set<string> | "every">();
  const existing = new Set(views.flatMap((v) => (v.layout === undefined ? [] : [v.layout])));
  const viewAssigns = controllers[0] && viewAssignsType(program, controllers[0].file);
  for (const controller of new Set([
    ...controllers,
    ...views.flatMap((v) => (v.controller ? [v.controller] : [])),
  ])) {
    const klass = controllerClass(program, controller);
    if (!klass) continue;
    members.set(
      controller,
      new Map([
        ...packagedAssigns(checker, viewAssigns, klass, typeText),
        ...controllerMembers(checker, klass, typeText, mappings),
      ]),
    );
    layouts.set(controller, layoutsOf(checker, controllers, existing, klass));
  }
  for (const view of views) {
    const partial = partialRegistryKey(view.rel) !== null;
    if (unresolved.has(view) || (partial ? unknownTarget : unknownTemplate)) view.resolved = false;
  }
  const renderingOf = (view: ViewShim, seen = new Set<ViewShim>()): Controller[] => {
    if (seen.has(view)) return [];
    seen.add(view);
    return [
      ...new Set([
        ...(view.layout !== undefined
          ? controllers.filter((c) => {
              const rendered = layouts.get(c);
              return rendered === "every" || rendered?.has(view.layout!);
            })
          : [...(view.controller ? [view.controller] : []), ...(renderedBy.get(view) ?? [])]),
        ...(view.resolved
          ? [...(renderedIn.get(view) ?? [])].flatMap((v) => renderingOf(v, seen))
          : []),
      ]),
    ];
  };
  for (const view of views) {
    const rendering = renderingOf(view);
    const merged = new Map<string, Set<string>>();
    for (const controller of rendering) {
      for (const [name, type] of members.get(controller) ?? []) {
        merged.set(name, (merged.get(name) ?? new Set<string>()).add(type));
      }
    }
    const fields = [...merged].map(([name, types]) => {
      const everywhere = rendering.every((c) => members.get(c)?.has(name));
      const key = JSON.stringify(name);
      const union = [...types, ...(everywhere ? [] : [`Helper<${key}>`])];
      const member = (type: string) =>
        union.length > 1 && type.includes("=>") ? `(${type})` : type;
      return `${key}: ${union.map(member).join(" | ")}`;
    });
    view.assigns = fields.length > 0 ? `{ ${fields.join("; ")} }` : "{}";
  }
  for (const [target, { calls, keys }] of renders) {
    for (const [name, count] of keys) if (count < calls) target.locals.get(name)!.add("undefined");
  }
  return views.some((view, i) => scopeSignature(view) !== before[i]);
}

function scopeSignature(view: ViewShim): string {
  return JSON.stringify([
    view.view,
    view.assigns,
    [...view.locals].map(([k, v]) => [k, [...v]]),
    view.resolved,
  ]);
}

function controllerClass(
  program: ts.Program,
  { file, name }: Controller,
): ts.ClassDeclaration | undefined {
  return program
    .getSourceFile(file)
    ?.statements.find(
      (s): s is ts.ClassDeclaration => ts.isClassDeclaration(s) && s.name?.text === name,
    );
}

function viewAssignsType(program: ts.Program, from: string): ts.Type | undefined {
  const checker = program.getTypeChecker();
  const { resolvedModule } = ts.resolveModuleName(
    "@blazetrails/actionview",
    from,
    EMIT_OPTIONS,
    ts.sys,
  );
  const actionview = resolvedModule && program.getSourceFile(resolvedModule.resolvedFileName);
  const module = actionview && checker.getSymbolAtLocation(actionview);
  const exported =
    module && checker.getExportsOfModule(module).find(({ name }) => name === "ViewAssigns");
  const aliased =
    exported && exported.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(exported)
      : exported;
  const declaration = aliased?.declarations?.[0];
  return declaration && checker.getTypeAtLocation(declaration);
}

function packagedAssigns(
  checker: ts.TypeChecker,
  viewAssigns: ts.Type | undefined,
  klass: ts.ClassDeclaration,
  typeText: (type: ts.Type) => string,
): Map<string, string> {
  const members = new Map<string, string>();
  const instance = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(klass.name!)!);
  for (let type: ts.Type | undefined = instance; type?.isClassOrInterface();) {
    const file = type.symbol.valueDeclaration?.getSourceFile().fileName;
    const prefix = file && /^.*\/app\/controllers\/(.+)-controller\.d\.ts$/u.exec(file)?.[1];
    const assigns = prefix && viewAssigns?.getProperty(prefix);
    if (assigns) {
      const entry = `import("@blazetrails/actionview").ViewAssigns[${JSON.stringify(prefix)}]`;
      for (const { name } of checker.getTypeOfSymbolAtLocation(assigns, klass).getProperties()) {
        const own = instance.getProperty(name);
        const inherited = type.getProperty(name);
        const ownType = own && checker.getTypeOfSymbolAtLocation(own, klass);
        const overridden =
          ownType !== undefined &&
          own!.declarations?.some((d) => !d.getSourceFile().isDeclarationFile) === true &&
          (inherited === undefined ||
            !checker.isTypeAssignableTo(
              checker.getTypeOfSymbolAtLocation(inherited, klass),
              ownType,
            ));
        members.set(name, overridden ? typeText(ownType) : `${entry}[${JSON.stringify(name)}]`);
      }
      return members;
    }
    type = checker.getBaseTypes(type)[0];
  }
  return members;
}

function controllerMembers(
  checker: ts.TypeChecker,
  klass: ts.ClassDeclaration,
  typeText: (type: ts.Type) => string,
  mappings: readonly DeviseMapping[],
): Map<string, string> {
  const instance = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(klass.name!)!);
  const members = new Map<string, string>();
  for (const prop of checker.getPropertiesOfType(instance)) {
    const declarations = prop.declarations ?? [];
    if (declarations.every((d) => d.getSourceFile().isDeclarationFile)) continue;
    const type = checker.getTypeOfSymbolAtLocation(prop, klass);
    if (type.getCallSignatures().length > 0) continue;
    members.set(prop.name, typeText(type));
  }
  const macros = classMacros(checker, klass);
  const groups = macros.filter(({ name }) => name === "deviseGroup");
  for (const { args, klass: declaring } of groups.sort((a, b) => b.depth - a.depth)) {
    const nearer = new Set<ts.Node>();
    for (let k: typeof klass | undefined = klass; k && k !== declaring;) {
      nearer.add(k);
      k = superclassOf(checker, k);
    }
    for (const [helper, [params, result]] of deviseGroupMembers(args, mappings)) {
      if (helper.startsWith("authenticate")) continue;
      const override = instance.getProperty(helper);
      members.set(
        helper,
        override?.declarations?.some((d) => nearer.has(d.parent))
          ? typeText(checker.getTypeOfSymbolAtLocation(override, klass))
          : `(${params}) => ${result}`,
      );
    }
  }
  for (const { name, args } of macros) {
    if (name === "deviseGroup") continue;
    for (const arg of args.flatMap(stringLiterals)) {
      const member = name === "helperMethod" && instance.getProperty(arg);
      if (member) members.set(arg, typeText(checker.getTypeOfSymbolAtLocation(member, klass)));
      if (name === "addFlashTypes") members.set(arg, "unknown");
    }
  }
  return members;
}

function stringLiterals(arg: ts.Expression): string[] {
  if (ts.isStringLiteral(arg)) return [arg.text];
  return ts.isArrayLiteralExpression(arg) ? arg.elements.flatMap(stringLiterals) : [];
}

function superclassOf(
  checker: ts.TypeChecker,
  klass: ts.ClassDeclaration,
): ts.ClassDeclaration | undefined {
  const superclass = klass.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
    ?.types[0];
  const parent = superclass && sourceDeclaration(checker, superclass.expression);
  return parent && ts.isClassDeclaration(parent) ? parent : undefined;
}

function layoutsOf(
  checker: ts.TypeChecker,
  controllers: readonly Controller[],
  existing: ReadonlySet<string>,
  klass: ts.ClassDeclaration,
): Set<string> | "every" {
  const layouts = new Set<string>();
  const add = (type: ts.Type): boolean => {
    if (type.isStringLiteral() && !type.value.startsWith(":")) {
      layouts.add(type.value.replace(/^layouts\//u, ""));
    } else if (checker.typeToString(type) !== "false") {
      return false;
    }
    return true;
  };
  const implied = (from: ts.ClassDeclaration | undefined): void => {
    for (let current = from; current; current = superclassOf(checker, current)) {
      const file = current.getSourceFile().fileName;
      const owner = controllers.find((c) => c.file === file && c.name === current.name?.text);
      const name = owner && dasherize(owner.path);
      if (name !== undefined && existing.has(name)) return void layouts.add(name);
    }
  };
  const declared = classMacros(checker, klass).filter((m) => m.name === "layout");
  const nearest = declared.filter((m) => m.depth === declared[0].depth).at(-1);
  const [value, conditions] = nearest?.args ?? [];
  if (value === undefined || value.kind === ts.SyntaxKind.NullKeyword) implied(klass);
  else if (!add(checker.getTypeAtLocation(value))) return "every";
  else if (conditions !== undefined) implied(klass);
  let every = false;
  const perRender = (options: ts.Expression): void => {
    let found: ts.Type[] = [];
    let wide = false;
    const read = (source: ts.Expression): void => {
      const type = checker.getTypeAtLocation(source);
      const layouts: ts.Type[] = [];
      let definite = true;
      for (const part of type.isUnion() ? type.types : [type]) {
        const property = part.getProperty("layout");
        const anything = part.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown);
        if (anything || (!property && part.getStringIndexType())) wide = true;
        if (property) layouts.push(checker.getTypeOfSymbolAtLocation(property, source));
        if (!property || property.flags & ts.SymbolFlags.Optional) definite = false;
      }
      found = definite ? layouts : [...found, ...layouts];
      if (definite) wide = false;
    };
    const literal = ts.isObjectLiteralExpression(options) ? options : undefined;
    if (!literal) read(options);
    for (const p of literal?.properties ?? []) {
      if (ts.isSpreadAssignment(p)) read(p.expression);
      else if (propertyName(p) === "layout") {
        found = [checker.getTypeAtLocation(option(literal!, "layout")!)];
        wide = false;
      }
    }
    if (wide) every = true;
    for (const each of found.flatMap((type) => (type.isUnion() ? type.types : [type]))) {
      if (each.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) continue;
      if (checker.typeToString(each) === "true") implied(klass);
      else if (!add(each)) every = true;
    }
  };
  const visit = (node: ts.Node): void => {
    const callee = ts.isCallExpression(node) ? node.expression : undefined;
    if (
      callee &&
      ts.isPropertyAccessExpression(callee) &&
      callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
      callee.name.text === "render"
    ) {
      (node as ts.CallExpression).arguments.slice(0, 2).forEach(perRender);
    }
    ts.forEachChild(node, visit);
  };
  for (let current: typeof klass | undefined = klass; current;) {
    visit(current);
    current = superclassOf(checker, current);
  }
  return every ? "every" : layouts;
}

const CLASS_MACROS = ["helperMethod", "layout", "addFlashTypes", "deviseGroup"];

interface ClassMacro {
  name: string;
  args: readonly ts.Expression[];
  depth: number;
  klass: ts.ClassDeclaration;
}

function classMacros(checker: ts.TypeChecker, klass: ts.ClassDeclaration): ClassMacro[] {
  const macros: ClassMacro[] = [];
  const scanned = new Set<ts.Node>();
  let depth = 0;
  let declaring = klass;
  const macro = (node: ts.Node, isSelf: (receiver?: ts.Expression) => boolean): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const [receiver, name] = ts.isPropertyAccessExpression(callee)
        ? [callee.expression, callee.name.text]
        : [undefined, ts.isIdentifier(callee) ? callee.text : ""];
      const viaCall = name === "call" && receiver !== undefined && ts.isIdentifier(receiver);
      const self = viaCall ? node.arguments[0] : receiver;
      const args = viaCall ? node.arguments.slice(1) : node.arguments;
      const macroName = viaCall ? receiver.text : name;
      if (CLASS_MACROS.includes(macroName) && isSelf(self)) {
        macros.push({ name: macroName, args, depth, klass: declaring });
      } else if (name === "include" && isSelf(node.arguments[0])) {
        for (const arg of node.arguments.slice(1)) {
          const included = sourceDeclaration(checker, arg);
          if (included) scanModule(included);
        }
      }
    }
    ts.forEachChild(node, (child) => macro(child, isSelf));
  };
  const resolvesTo =
    (declaration: ts.Node, thisIsSelf: boolean) =>
    (receiver?: ts.Expression): boolean =>
      receiver !== undefined &&
      ((thisIsSelf && receiver.kind === ts.SyntaxKind.ThisKeyword) ||
        sourceDeclaration(checker, receiver) === declaration);
  const isIncludedHook = (name: ts.PropertyName): boolean =>
    (ts.isIdentifier(name) && name.text === "included") ||
    (ts.isComputedPropertyName(name) &&
      ts.isIdentifier(name.expression) &&
      name.expression.text === "included");
  const scanModule = (declaration: ts.Node): void => {
    if (scanned.has(declaration)) return;
    scanned.add(declaration);
    const findHook = (node: ts.Node): void => {
      if (
        (ts.isMethodDeclaration(node) || ts.isPropertyAssignment(node)) &&
        isIncludedHook(node.name)
      ) {
        const hook = ts.isPropertyAssignment(node) ? node.initializer : node;
        const base =
          (ts.isMethodDeclaration(hook) ||
            ts.isArrowFunction(hook) ||
            ts.isFunctionExpression(hook)) &&
          hook.parameters[0];
        if (base && hook.body) macro(hook.body, resolvesTo(base, false));
        return;
      }
      if (ts.isFunctionLike(node)) return;
      ts.forEachChild(node, findHook);
    };
    findHook(declaration);
  };
  const scanClass = (declaration: ts.ClassDeclaration): void => {
    if (scanned.has(declaration)) return;
    scanned.add(declaration);
    declaring = declaration;
    const inClass = resolvesTo(declaration, true);
    for (const member of declaration.members) {
      if (ts.isClassStaticBlockDeclaration(member)) {
        macro(member.body, inClass);
      } else if (
        ts.isPropertyDeclaration(member) &&
        member.initializer &&
        ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Static
      ) {
        macro(member.initializer, inClass);
      }
    }
    const atTopLevel = resolvesTo(declaration, false);
    for (const statement of declaration.getSourceFile().statements) {
      if (ts.isExpressionStatement(statement)) macro(statement, atTopLevel);
    }
    const parent = superclassOf(checker, declaration);
    depth++;
    if (parent) scanClass(parent);
  };
  scanClass(klass);
  return macros;
}

function elementType(
  checker: ts.TypeChecker,
  type: ts.Type,
  at: ts.Expression,
): ts.Type | undefined {
  const collection = checker.getNonNullableType(type);
  const toArray = checker.getPropertyOfType(collection, "toArray");
  const [signature] = toArray
    ? checker.getTypeOfSymbolAtLocation(toArray, at).getCallSignatures()
    : [];
  const list = signature ? checker.getAwaitedType(signature.getReturnType()) : undefined;
  return checker.getIndexTypeOfType(list ?? collection, ts.IndexKind.Number);
}

function sourceDeclaration(
  checker: ts.TypeChecker,
  expr: ts.Expression,
): ts.Declaration | undefined {
  let symbol = checker.getSymbolAtLocation(expr);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  return declaration && !declaration.getSourceFile().isDeclarationFile ? declaration : undefined;
}

type RenderSite =
  | {
      name: string;
      locals?: ts.Expression;
      options?: ts.ObjectLiteralExpression;
      broadcaster?: ts.Expression;
      collection?: ts.Expression;
      except?: string[];
    }
  | { object: ts.Expression; locals?: ts.Expression }
  | { template: string | undefined; locals?: ts.Expression; untyped?: boolean }
  | { assigns: string };

function renderSite(
  call: ts.CallExpression,
  inController: boolean,
): RenderSite | "unknown" | undefined {
  const callee = call.expression;
  const isRender = ts.isIdentifier(callee)
    ? callee.text === "render"
    : ts.isPropertyAccessExpression(callee) &&
      callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
      callee.name.text === "render";
  if (!isRender) return jbuilderRenderSite(call) ?? turboStreamRenderSite(call);
  const [first, second] = call.arguments;
  if (!first) return undefined;
  if (ts.isStringLiteral(first)) {
    if (!inController) return { name: first.text, locals: second };
    if (second === undefined || !passesLocals(second)) return { assigns: first.text };
    const typeable =
      ts.isObjectLiteralExpression(second) &&
      !second.properties.map(propertyName).includes(undefined);
    return {
      template: first.text,
      locals: typeable ? option(second, "locals") : undefined,
      untyped: !typeable,
    };
  }
  if (!ts.isObjectLiteralExpression(first)) return { object: first, locals: second };
  const keys = first.properties.map(propertyName);
  if (keys.includes(undefined)) return "unknown";
  const block = !inController && call.arguments.slice(1).some((arg) => isFunction(arg));
  const partialKey = block ? "layout" : "partial";
  if (!keys.includes(partialKey)) {
    const template = option(first, "template");
    const action = template ? undefined : option(first, "action");
    if (!keys.includes("locals")) {
      const named = template ?? action;
      if (!inController || named === undefined) return undefined;
      if (!ts.isStringLiteral(named)) return template ? { template: undefined } : undefined;
      return { assigns: action ? dasherize(underscore(named.text)) : named.text };
    }
    const named = template ?? action;
    return {
      template: named
        ? ts.isStringLiteral(named)
          ? action
            ? dasherize(underscore(named.text))
            : named.text
          : undefined
        : inController
          ? actionName(call)
          : undefined,
      locals: option(first, "locals"),
    };
  }
  const partial = option(first, partialKey);
  if (partial && ts.isStringLiteral(partial)) {
    const implicitLocals = keys.some((k) => k === "collection" || k === "object" || k === "as");
    return {
      name: partial.text,
      locals: option(first, "locals"),
      options: implicitLocals ? first : undefined,
    };
  }
  return "unknown";
}

function jbuilderRenderSite(call: ts.CallExpression): RenderSite | "unknown" | undefined {
  const callee = call.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) ||
    callee.expression.text !== "json"
  ) {
    return undefined;
  }
  const args = call.arguments;
  if (callee.name.text === "arrayBang") {
    const [collection, options] = args;
    if (args.length !== 2 || !ts.isObjectLiteralExpression(options)) return undefined;
    const keys = options.properties.map(propertyName);
    if (keys.includes(undefined)) return "unknown";
    if (!keys.includes("partial") || !keys.includes("as")) return undefined;
    return renderPartialWithOptions(option(options, "partial"), options, collection);
  }
  if (callee.name.text !== "partialBang" || args.length === 0) return undefined;
  const last = args.at(-1)!;
  if (args.length === 1 && !ts.isStringLiteral(last) && !ts.isObjectLiteralExpression(last)) {
    return { object: last };
  }
  if (args.length === 2 && !ts.isObjectLiteralExpression(last)) {
    const [first] = args;
    if (!ts.isStringLiteral(first)) return "unknown";
    return { name: first.text, locals: last, except: ["partial", "as", "collection", "cached"] };
  }
  const options = ts.isObjectLiteralExpression(last) ? last : undefined;
  const first = options === last && args.length === 1 ? undefined : args[0];
  if (options?.properties.map(propertyName).includes(undefined)) return "unknown";
  return renderPartialWithOptions(first ?? (options && option(options, "partial")), options);
}

function renderPartialWithOptions(
  partial: ts.Expression | undefined,
  options: ts.ObjectLiteralExpression | undefined,
  collection?: ts.Expression,
): RenderSite | "unknown" {
  if (!partial || !ts.isStringLiteral(partial)) return "unknown";
  const keys = options?.properties.map(propertyName) ?? [];
  const explicit = keys.includes("locals");
  const implicitLocals =
    collection !== undefined ||
    keys.some((k) => k === "collection" || k === "object" || k === "as");
  return {
    name: partial.text,
    locals: options && (explicit ? option(options, "locals") : options),
    except:
      explicit || options === undefined ? undefined : ["partial", "as", "collection", "cached"],
    options: implicitLocals ? options : undefined,
    collection,
  };
}

function turboStreamRenderSite(call: ts.CallExpression): RenderSite | undefined {
  const callee = call.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !(
      (ts.isIdentifier(callee.expression) && callee.expression.text === "turboStream") ||
      /^broadcast\w*To$/u.test(callee.name.text)
    )
  ) {
    return undefined;
  }
  const options = call.arguments.find(
    (arg): arg is ts.ObjectLiteralExpression =>
      ts.isObjectLiteralExpression(arg) && arg.properties.map(propertyName).includes("partial"),
  );
  const partial = options && option(options, "partial");
  if (!partial || !ts.isStringLiteral(partial)) return undefined;
  return {
    name: partial.text,
    locals: option(options, "locals"),
    broadcaster:
      ts.isIdentifier(callee.expression) && callee.expression.text === "turboStream"
        ? undefined
        : callee.expression,
  };
}

function actionName(call: ts.CallExpression): string | undefined {
  const method = ts.findAncestor(
    call.parent,
    (node) => ts.isFunctionLike(node) && !ts.isArrowFunction(node),
  );
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected | ts.ModifierFlags.Static;
  return method &&
    ts.isMethodDeclaration(method) &&
    ts.isClassDeclaration(method.parent) &&
    ts.isIdentifier(method.name) &&
    !(ts.getCombinedModifierFlags(method) & hidden)
    ? dasherize(underscore(method.name.text))
    : undefined;
}

function localVariable({ name }: { name: string }): string | undefined {
  const base = name.endsWith("/") ? "" : path.posix.basename(name);
  const own = /^_?(.*?)(?:\.\w+)*$/u.exec(base)?.[1];
  return own?.replace(/[-_]+([a-z\d])/giu, (_, start: string) => start.toUpperCase()) || undefined;
}

function propertyName(p: ts.ObjectLiteralElementLike): string | undefined {
  return (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
    (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
    ? p.name.text
    : undefined;
}

function option(hash: ts.ObjectLiteralExpression, key: string): ts.Expression | undefined {
  const property = hash.properties.find((p) => propertyName(p) === key);
  return property && ts.isPropertyAssignment(property)
    ? property.initializer
    : property && ts.isShorthandPropertyAssignment(property)
      ? property.name
      : undefined;
}

function passesLocals(options: ts.Expression): boolean {
  if (!ts.isObjectLiteralExpression(options)) return true;
  const keys = options.properties.map(propertyName);
  return keys.includes(undefined) || keys.includes("locals");
}

function isFunction(node: ts.Expression): boolean {
  if (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === BLOCK_MARK &&
    node.arguments.length === 1
  ) {
    return isFunction(node.arguments[0]);
  }
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

async function packageDeclarations(cwd: string): Promise<string[]> {
  const manifest = path.join(cwd, "package.json");
  if (!(await exists(manifest))) return [];
  const { exports = {} } = JSON.parse(await fs.readFile(manifest, "utf8")) as {
    exports?: string | Record<string, string | { types?: string } | null>;
  };
  const files = Object.entries(exports)
    .filter(([subpath]) => subpath.startsWith(".") && !subpath.includes("*"))
    .flatMap(([, target]) =>
      typeof target === "object" && target?.types !== undefined
        ? [path.join(cwd, target.types)]
        : [],
    );
  const found = await Promise.all(files.map(exists));
  return files.filter((_, i) => found[i]);
}

function delegatesOf(controller: string): string {
  return `Pick<${controller}, Extract<import("@blazetrails/actionview").ControllerDelegate | "request", keyof ${controller}>>`;
}

function packagedScope(viewsDir: string): string {
  const { resolvedModule } = ts.resolveModuleName(
    "@blazetrails/actionpack",
    path.join(viewsDir, "view.ts"),
    EMIT_OPTIONS,
    ts.sys,
  );
  if (resolvedModule === undefined) return "unknown";
  return `${delegatesOf('import("@blazetrails/actionpack").ActionController.Base')} & import("@blazetrails/actionpack").BaseHelpers`;
}

async function templateScope(
  appDir: string,
  rel: string,
  shimDir: string,
  helpers: readonly string[],
  controllers: readonly Controller[],
  mailers: Mailers,
  packaged: string | undefined,
  mappings: readonly DeviseMapping[],
): Promise<
  Pick<ViewShim, "view" | "assigns" | "locals" | "model" | "base" | "controller" | "layout">
> {
  const view = ['import("@blazetrails/actionview").Base'];
  for (const file of helpers) {
    const name = constantName(file.replace(/[-_]helper\.ts$/u, ""));
    view.push(
      `(typeof import(${importPath(shimDir, path.join(appDir, "helpers", file))}))["${name}Helper"]`,
    );
  }
  const prefix = path.posix.dirname(rel);
  const layout = /^layouts\/((?:[^/]+\/)*[^_/][^/.]*)\./u.exec(rel)?.[1];
  const helperNames = engineOfView(appDir, rel)?.helperNames ?? applicationHelperNames();
  view.push(
    `{ ${[
      ...helperMembers(
        isMailerView(rel, layout, mailers) ? urlHelperNames(helperNames) : helperNames,
      ),
      ...mountedMembers(),
      ...(isMailerView(rel, layout, mailers) ? [] : deviseHelperMembers(mappings, shimDir)),
    ].join(" ")} }`,
    'Record<"alert" | "notice", unknown>',
  );
  const ownController =
    layout === undefined ? controllers.find((c) => dasherize(c.path) === prefix) : undefined;
  const controller =
    ownController ??
    (layout === undefined ? mailers.classes.find((m) => m.path === prefix) : undefined);
  const helpersFrom =
    ownController ??
    (isMailerView(rel, layout, mailers)
      ? controller
      : controllers.find((c) => c.path === "application"));
  if (helpersFrom !== undefined) {
    view.push(
      `((typeof import(${importPath(shimDir, helpersFrom.file)}))[${JSON.stringify(helpersFrom.name)}] extends { _helpers: infer H } ? H : unknown)`,
    );
  }
  const helperSources = new Set([helpersFrom, controllers.find((c) => c.path === "application")]);
  for (const source of helperSources) {
    for (const [file, name] of source?.helpers ?? []) {
      view.push(`(typeof import(${importPath(shimDir, file)}))[${JSON.stringify(name)}]`);
    }
  }
  const delegatesFrom = controller ?? helpersFrom;
  if (delegatesFrom !== undefined) {
    const instance = `InstanceType<(typeof import(${importPath(shimDir, delegatesFrom.file)}))[${JSON.stringify(delegatesFrom.name)}]>`;
    view.push(delegatesOf(instance));
  }
  if (controller === undefined && (layout === undefined || packaged !== undefined)) {
    const prefixes = [
      prefix,
      ...mappings
        .map(({ scopedPath }) => `${dasherize(scopedPath)}/`)
        .filter((scoped) => prefix.startsWith(scoped))
        .map((scoped) => `devise/${prefix.slice(scoped.length)}`),
    ];
    const assigns = prefixes
      .flatMap((prefix) => [
        path.posix.join(prefix, path.posix.basename(rel).replace(/\..*$/u, "")),
        ...(layout === undefined ? [prefix] : []),
      ])
      .reduceRight(
        (rest, key) =>
          `(import("@blazetrails/actionview").ViewAssigns extends { ${JSON.stringify(key)}: infer A } ? A : ${rest})`,
        "unknown",
      );
    view.push(assigns);
    if (delegatesFrom === undefined && packaged !== undefined) {
      view.push(
        `(${assigns} extends { controller: infer C } ? [C] extends [null] ? unknown : ${delegatesOf("C")} : ${packaged})`,
      );
    }
  }
  const locals = new Map<string, Set<string>>();
  let modelClass: ViewShim["model"];
  const partial = /^_([a-z_]\w*)/u.exec(path.posix.basename(rel));
  const element = partial?.[1];
  if (element !== undefined && path.posix.basename(prefix) === pluralize(element)) {
    const namespace = prefix.split("/").slice(0, -1);
    const model = path.join(
      appDir,
      "models",
      ...namespace.map(dasherize),
      `${dasherize(element)}.ts`,
    );
    if (await exists(model)) {
      const klass = constantName([...namespace, element].join("/"));
      locals.set(element, new Set([`import(${JSON.stringify(model)}).${klass}`]));
      modelClass = { file: model, klass };
    }
  }
  return {
    view,
    assigns: "{}",
    locals,
    model: modelClass,
    base: { view: [...view], locals: new Map(locals) },
    controller,
    layout,
  };
}

function templateFormat(rel: string): string | undefined {
  return /\.([^./+]+)(?:\+[^./]*)?\.[^./]+$/u.exec(path.posix.basename(rel))?.[1];
}

function partialRegistryKey(rel: string): string | null {
  const parts = rel.replace(/\.(?:tse|jbuilder)$/u, "").split("/");
  const filename = parts[parts.length - 1];
  if (!filename.startsWith("_")) return null;
  const nameWithoutUnderscore = filename.slice(1).replace(/\.[^.]+$/u, "");
  return [...parts.slice(0, -1), nameWithoutUnderscore].join("/");
}

function emitRegistryAugmentation(entries: Array<{ key: string; localsType: string }>): string {
  const lines: string[] = [
    "// AUTO-GENERATED by `trails build` — do not edit.",
    "// Regenerate by running `bin/trails build`.",
    "",
    "export {};",
    "",
    'declare module "@blazetrails/actionview" {',
    "  interface TemplateRegistry {",
  ];
  for (const { key, localsType } of entries) {
    lines.push(`    ${JSON.stringify(key)}: ${localsType};`);
  }
  lines.push("  }", "}", "");
  return lines.join("\n");
}

interface RouteSet {
  namedRoutes: { helperNames(): string[] };
  mountedHelpers(): {
    prototype: Record<string, (this: object) => { routes: RouteSet }>;
  };
}

interface Engine {
  config: { defaultScope: Record<string, unknown> | null };
  isolated(): boolean;
  root(): unknown;
  paths(): { get(path: string): { existent(): string[] } | undefined };
  routes(): RouteSet;
}

interface Application extends Engine {
  autoloaders: { main: { allExpectedCpaths(): Promise<Record<string, string>> } };
}

interface MountableEngine {
  module: string | undefined;
  name: string;
  root: string;
  paths(path: string): readonly string[];
  helperNames: readonly string[];
}

interface EngineClass {
  file: string;
  name: string;
  helperNames: readonly string[];
  hostOnlyNames?: readonly string[];
  includedTypes?: ReadonlyMap<string, string>;
  exported?: boolean;
}

function applicationHelperNames(): string[] {
  return application()?.routes().namedRoutes.helperNames() ?? [];
}

function isEngine(railtie: unknown): railtie is Engine {
  return railtie instanceof TopLevel.Trails!.Engine;
}

function application(): Application | undefined {
  return (TopLevel.Trails?.application ?? undefined) as Application | undefined;
}

function engines(): MountableEngine[] {
  const engines: MountableEngine[] = [];
  for (const engine of TopLevel.Trails?.application?.railties() ?? []) {
    if (!isEngine(engine)) continue;
    const module = engine.isolated() ? engine.config.defaultScope?.module : undefined;
    engines.push({
      module: typeof module === "string" ? module : undefined,
      name: rbModName(engine.constructor) ?? "",
      root: `${engine.root()}`,
      paths: (path) => engine.paths().get(path)?.existent() ?? [],
      helperNames: engine.routes().namedRoutes.helperNames(),
    });
  }
  return engines.sort((a, b) => (b.module?.length ?? 0) - (a.module?.length ?? 0));
}

function namespaceEngine(
  engines: readonly MountableEngine[],
  virtualPath: string,
): MountableEngine | undefined {
  return engines.find(
    ({ module }) => module !== undefined && underscore(virtualPath).startsWith(`${module}/`),
  );
}

function engineOfView(appDir: string, rel: string): MountableEngine | undefined {
  const all = engines();
  return (
    namespaceEngine(all, rel.replace(/^layouts\//u, "")) ??
    all.find(({ module, root }) => module !== undefined && path.join(root, "app") === appDir)
  );
}

async function engineClasses(cwd: string, host: ts.CompilerHost): Promise<EngineClass[]> {
  const all = engines();
  if (all.every(({ module, helperNames }) => module === undefined && helperNames.length === 0)) {
    return [];
  }
  const appClasses: AppClass[] = [];
  const dirs = (name: string): Set<string> =>
    new Set([
      ...(application()!.paths().get(name)?.existent() ?? []),
      ...all.flatMap((engine) => engine.paths(name)),
    ]);
  for (const dir of dirs("app/controllers")) {
    for (const { file, name, path: controllerPath } of await allControllers(dir)) {
      const engine = namespaceEngine(all, controllerPath);
      const hostNames = applicationHelperNames();
      appClasses.push({ file, name, engine, helperNames: engine?.helperNames ?? [], hostNames });
    }
  }
  for (const dir of dirs("app/mailers")) {
    for (const { file, name, path: mailerPath } of (await allMailers(dir)).classes) {
      const engine = namespaceEngine(all, mailerPath);
      const helperNames = urlHelperNames(engine?.helperNames ?? []);
      const hostNames = urlHelperNames(applicationHelperNames());
      appClasses.push({ file, name, engine, helperNames, hostNames });
    }
  }
  const classes: EngineClass[] = await withHostOnlyNames(appClasses, host);
  for (const file of await testFiles(path.join(cwd, "test"))) {
    for (const { name, exported, engineName, importedFrom } of includedEngines(
      file,
      await fs.readFile(file, "utf8"),
    )) {
      const engine =
        all.find((e) => e.name === engineName) ??
        all
          .filter(({ root }) => importedFrom?.startsWith(root + path.sep))
          .sort((a, b) => b.root.length - a.root.length)[0];
      classes.push({ file, name, exported, helperNames: engine?.helperNames ?? [] });
    }
  }
  return classes.filter(
    ({ helperNames, hostOnlyNames = [], includedTypes }) =>
      helperNames.length + hostOnlyNames.length + (includedTypes?.size ?? 0) > 0,
  );
}

interface AppClass {
  file: string;
  name: string;
  engine: MountableEngine | undefined;
  helperNames: readonly string[];
  hostNames: readonly string[];
}

const FULL_TYPE = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType;
const FRAMEWORK_BASE = /^@blazetrails\/action(?:pack|mailer)(?:\/|$)/u;

async function withHostOnlyNames(
  classes: readonly AppClass[],
  host: ts.CompilerHost,
): Promise<EngineClass[]> {
  const byKey = new Map(classes.map((c) => [`${c.file}#${c.name}`, c]));
  const parents = new Map<AppClass, AppClass | "framework" | undefined>();
  const declared = new Map<AppClass, string[]>();
  const extended: AppClass[] = [];
  const includedTypes = new Map<AppClass, Map<string, string>>();
  for (const appClass of classes) {
    const { file, name } = appClass;
    const text = await fs.readFile(file, "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
    const declaration = source.statements
      .filter((statement) => ts.isClassDeclaration(statement))
      .find((statement) => statement.name?.text === name);
    const merged = mergedInterfaces(source, name);
    if (appClass.engine && merged.some((i) => i.heritageClauses !== undefined)) {
      extended.push(appClass);
    }
    declared.set(
      appClass,
      [...(declaration?.members ?? []), ...merged.flatMap((i) => [...i.members])].flatMap((m) =>
        m.name !== undefined && ts.isIdentifier(m.name) ? [m.name.text] : [],
      ),
    );
    const superclass = declaration?.heritageClauses?.find(
      (h) => h.token === ts.SyntaxKind.ExtendsKeyword,
    )?.types[0]?.expression;
    const constant = superclass && constantPath(superclass)?.split("::");
    if (constant === undefined) continue;
    const imported = importOf(source, constant[0]);
    if (imported !== undefined && FRAMEWORK_BASE.test(imported.specifier)) {
      parents.set(appClass, "framework");
    } else if (constant.length === 1) {
      const from = imported === undefined ? file : importedFile(source, constant[0]);
      parents.set(appClass, byKey.get(`${from}#${imported?.name ?? constant[0]}`));
    }
  }
  if (extended.length > 0) {
    const program = ts.createProgram({
      rootNames: extended.map(({ file }) => file),
      options: EMIT_OPTIONS,
      host,
    });
    const checker = program.getTypeChecker();
    for (const appClass of extended) {
      const types = new Map<string, string>();
      includedTypes.set(appClass, types);
      for (const { heritageClauses = [] } of mergedInterfaces(
        program.getSourceFile(appClass.file)!,
        appClass.name,
      )) {
        for (const base of heritageClauses.flatMap(({ types }) => [...types])) {
          for (const property of checker.getPropertiesOfType(checker.getTypeAtLocation(base))) {
            if (declared.get(appClass)!.includes(property.name)) continue;
            declared.get(appClass)!.push(property.name);
            if (!appClass.hostNames.includes(property.name)) continue;
            types.set(
              property.name,
              checker.typeToString(checker.getTypeOfSymbol(property), undefined, FULL_TYPE),
            );
          }
        }
      }
    }
  }
  const taken = new Map<AppClass, Set<string>>();
  for (const appClass of classes) {
    const chain = new Set<AppClass>();
    let current: AppClass | "framework" | undefined = appClass;
    while (typeof current === "object" && !chain.has(current)) {
      chain.add(current);
      current = parents.get(current);
    }
    if (current !== "framework") continue;
    const root = [...chain].at(-1)!;
    const names = taken.get(root) ?? new Set();
    taken.set(root, names);
    const { engine, helperNames, hostNames } = appClass;
    const own = engine === undefined ? hostNames : helperNames;
    for (const name of [...own, ...declared.get(appClass)!]) names.add(name);
  }
  return classes.map((appClass) => {
    const names = appClass.engine && taken.get(appClass);
    return {
      ...appClass,
      hostOnlyNames: appClass.hostNames.filter((n) => names?.has(n) === false),
      includedTypes: new Map(
        [...(includedTypes.get(appClass) ?? [])].filter(
          ([name]) => !appClass.helperNames.includes(name),
        ),
      ),
    };
  });
}

function mergedInterfaces(source: ts.SourceFile, name: string): ts.InterfaceDeclaration[] {
  return source.statements
    .filter((statement) => ts.isInterfaceDeclaration(statement))
    .filter((statement) => statement.name.text === name);
}

async function testFiles(dir: string): Promise<string[]> {
  if (!(await exists(dir))) return [];
  const files: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== "node_modules" && !entry.name.startsWith(".")) {
      files.push(...(await testFiles(file)));
    } else if (entry.isFile() && /(?<!\.d)\.ts$/u.test(entry.name)) files.push(file);
  }
  return files.sort();
}

interface IncludedEngine {
  name: string;
  exported: boolean;
  engineName: string;
  importedFrom: string | undefined;
}

function includedEngines(file: string, text: string): IncludedEngine[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const included: IncludedEngine[] = [];
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement) || statement.name === undefined) continue;
    const exported =
      statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    for (const member of statement.members) {
      if (!ts.isClassStaticBlockDeclaration(member)) continue;
      for (const node of member.body.statements) {
        if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression)) continue;
        const { expression: callee, arguments: args } = node.expression;
        if (!ts.isIdentifier(callee) || callee.text !== "include") continue;
        if (args[0]?.kind !== ts.SyntaxKind.ThisKeyword) continue;
        for (const mod of args.slice(1)) {
          const engineName = urlHelpersReceiver(mod);
          if (engineName === undefined) continue;
          included.push({
            name: statement.name.text,
            exported,
            engineName: engineName.replace(/^TopLevel::/u, ""),
            importedFrom: importedFile(source, engineName.split("::")[0]),
          });
        }
      }
    }
  }
  return included;
}

function importOf(
  source: ts.SourceFile,
  name: string,
): { specifier: string; name: string } | undefined {
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const specifier = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    if (statement.importClause?.name?.text === name) return { specifier, name };
    if (bindings === undefined) continue;
    if (!ts.isNamedImports(bindings)) {
      if (bindings.name.text === name) return { specifier, name };
      continue;
    }
    const element = bindings.elements.find((e) => e.name.text === name);
    if (element) return { specifier, name: (element.propertyName ?? element.name).text };
  }
  return undefined;
}

function importedFile(source: ts.SourceFile, name: string): string | undefined {
  const imported = importOf(source, name);
  return (
    imported &&
    ts.resolveModuleName(imported.specifier, source.fileName, EMIT_OPTIONS, ts.sys).resolvedModule
      ?.resolvedFileName
  );
}

function urlHelpersReceiver(mod: ts.Expression): string | undefined {
  let node = mod;
  for (const method of ["urlHelpers", "routes", "instance"]) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) break;
    if (node.expression.name.text !== method) return undefined;
    node = unwrap(node.expression.expression);
  }
  return node === mod ? undefined : constantPath(node);
}

function unwrap(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node)
    ? unwrap(node.expression)
    : node;
}

function constantPath(node: ts.Expression): string | undefined {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) {
    const scope = constantPath(unwrap(node.expression));
    return scope === undefined ? undefined : `${scope}::${node.name.text}`;
  }
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return undefined;
  const name = node.expression.text === "constGet" ? node.arguments[1] : undefined;
  return name !== undefined && ts.isStringLiteral(name) ? name.text : undefined;
}

function urlHelperNames(helperNames: readonly string[]): string[] {
  return helperNames.filter((name) => name.endsWith("Url"));
}

function helperMembers(helperNames: readonly string[]): string[] {
  return helperNames.map((name) => `${name}(...args: unknown[]): string;`);
}

function mountedMembers(): string[] {
  const mounted = application()?.routes().mountedHelpers().prototype;
  if (mounted === undefined) return [];
  return Object.getOwnPropertyNames(mounted)
    .filter((key) => key.startsWith("_") && Object.hasOwn(mounted, key.slice(1)))
    .map((key) => {
      const { routes } = mounted[key].call({ _routesContext: () => null });
      const names = routes.namedRoutes.helperNames();
      return `readonly ${key.slice(1)}: InstanceType<(typeof import("@blazetrails/actionpack"))["ActionDispatch"]["Routing"]["RoutesProxy"]> & { ${helperMembers(names).join(" ")} };`;
    });
}

interface DeviseMapping {
  name: string;
  scopedPath: string;
  className: string;
  file: string | undefined;
}

async function deviseMappings(): Promise<DeviseMapping[]> {
  const { Devise } = TopLevel as {
    Devise?: { mappings?: Record<string, Omit<DeviseMapping, "file">> };
  };
  const app = application();
  const mappings = Devise?.mappings;
  if (mappings === undefined || app === undefined) return [];
  const files = new Map(
    Object.entries(await app.autoloaders.main.allExpectedCpaths())
      .filter(([file]) => /\.[jt]s$/u.test(file))
      .reverse()
      .map(([file, cpath]) => [cpath, file]),
  );
  return Object.values(mappings).map(({ name, scopedPath, className }) => ({
    name,
    scopedPath,
    className,
    file: files.get(className.replace(/^::/u, "")),
  }));
}

function deviseHelperMembers(mappings: readonly DeviseMapping[], fromDir: string): string[] {
  return mappings.flatMap(({ name: scope, className, file }) => {
    const name = camelize(scope);
    const model =
      file === undefined
        ? "unknown"
        : `import(${importPath(fromDir, file)}).${className.split("::").at(-1)} | null`;
    return [
      `is${name}SignedIn(): Promise<boolean>;`,
      `current${name}(): Promise<${model}>;`,
      `${camelize(scope, "lower")}Session(): Promise<Record<string, unknown> | null>;`,
    ];
  });
}

interface DeviseGroup {
  file: string;
  name: string;
  members: string[];
}

function deviseGroups(
  program: ts.Program,
  controllers: readonly Controller[],
  mappings: readonly DeviseMapping[],
): DeviseGroup[] {
  const checker = program.getTypeChecker();
  const classes = new Set<ts.ClassDeclaration>();
  for (const controller of controllers) {
    let klass = controllerClass(program, controller);
    while (klass && !classes.has(klass)) {
      classes.add(klass);
      klass = superclassOf(checker, klass);
    }
  }
  return [...classes].flatMap((klass) => {
    if (klass.name === undefined) return [];
    const own = klass.members.map((m) => m.name && ts.isIdentifier(m.name) && m.name.text);
    const members = new Map(
      classMacros(checker, klass)
        .filter(({ name, depth }) => name === "deviseGroup" && depth === 0)
        .flatMap(({ args }) => deviseGroupMembers(args, mappings))
        .map(([helper, [params, result]]) => [
          helper,
          own.includes(helper)
            ? `${helper}: (${params}) => ${result};`
            : `${helper}(${params}): ${result};`,
        ]),
    );
    if (members.size === 0) return [];
    const file = klass.getSourceFile().fileName;
    return [{ file, name: klass.name.text, members: [...members.values()] }];
  });
}

function deviseGroupMembers(
  [groupName, opts]: readonly ts.Expression[],
  mappings: readonly DeviseMapping[],
): Array<[string, [params: string, result: string]]> {
  if (groupName === undefined || !ts.isStringLiteral(groupName)) return [];
  const group = camelize(groupName.text);
  const groups = camelize(pluralize(groupName.text));
  const list = opts && ts.isObjectLiteralExpression(opts) ? option(opts, "contains") : undefined;
  const contains = list && ts.isArrayLiteralExpression(list) ? [...list.elements] : [undefined];
  const models = contains.map((scope) => {
    const mapping =
      scope && ts.isStringLiteral(scope)
        ? mappings.find(({ name }) => name === scope.text)
        : undefined;
    return mapping?.file === undefined
      ? "unknown"
      : `import("${mapping.file.replace(/\.[jt]s$/u, "")}").${mapping.className.split("::").at(-1)}`;
  });
  const model = [...new Set(models)].join(" | ") || "never";
  const favorite = "favorite?: string | null";
  return [
    [`authenticate${group}Bang`, [`${favorite}, opts?: Record<string, unknown>`, "Promise<void>"]],
    [`is${group}SignedIn`, ["", "Promise<boolean>"]],
    [`current${group}`, [favorite, `Promise<${model} | null>`]],
    [`current${groups}`, ["", `Promise<Array<${model}>>`]],
  ];
}

function emitRoutesAugmentation(
  outDir: string,
  classes: readonly EngineClass[],
  mappings: readonly DeviseMapping[],
  groups: readonly DeviseGroup[],
): string {
  const mounted = mountedMembers();
  const members = [...helperMembers(applicationHelperNames()), ...mounted];
  const mailerMembers = [...helperMembers(urlHelperNames(applicationHelperNames())), ...mounted];
  const body = (indent: string) => members.map((m) => `${indent}${m}`);
  const deviseMembers = [
    ...mappings.map(
      ({ name }) =>
        `authenticate${camelize(name)}Bang(opts?: Record<string, unknown>): Promise<unknown>;`,
    ),
    ...deviseHelperMembers(mappings, outDir),
  ].map((m) => `      ${m}`);
  const included = new Map<string, readonly string[]>();
  for (const { file, name, exported, helperNames } of classes) {
    if (exported !== false) continue;
    const key = JSON.stringify(`${JSON.parse(importPath(outDir, file))}#${name}`);
    included.set(key, [...(included.get(key) ?? []), ...helperNames]);
  }
  return [
    "// AUTO-GENERATED by `trails build` — do not edit.",
    "// Regenerate by running `bin/trails build`.",
    "",
    "export {};",
    "",
    'declare module "@blazetrails/actionpack" {',
    "  namespace ActionController {",
    "    interface Base {",
    ...body("      "),
    ...deviseMembers,
    "    }",
    "    interface API {",
    ...body("      "),
    ...deviseMembers,
    "    }",
    "  }",
    "}",
    "",
    'declare module "@blazetrails/actionmailer" {',
    "  interface Base {",
    ...mailerMembers.map((m) => `    ${m}`),
    "  }",
    "}",
    "",
    'declare module "@blazetrails/actionpack/testing" {',
    "  interface IntegrationTest<App> {",
    ...body("    "),
    "  }",
    "}",
    "",
    'declare module "@blazetrails/actionpack/system-testing" {',
    "  interface SystemTestCase {",
    ...body("    "),
    "  }",
    "}",
    "",
    ...classes
      .filter(({ exported }) => exported !== false)
      .flatMap(({ file, name, helperNames, hostOnlyNames = [], includedTypes = new Map() }) => [
        `declare module ${importPath(outDir, file)} {`,
        `  interface ${name} {`,
        ...helperMembers(helperNames).map((m) => `    ${m}`),
        ...hostOnlyNames.map((hostOnly) => `    ${hostOnly}: never;`),
        ...[...includedTypes].map(([n, type]) => `    ${n}: ${relocateImports(type, outDir)};`),
        "  }",
        "}",
        "",
      ]),
    ...groups.flatMap(({ file, name, members }) => [
      `declare module ${importPath(outDir, file)} {`,
      `  interface ${name} {`,
      ...members.map((m) => `    ${relocateImports(m, outDir)}`),
      "  }",
      "}",
      "",
    ]),
    "export interface UrlHelpersIncluded {",
    ...[...included].map(([key, names]) => `  ${key}: { ${helperMembers(names).join(" ")} };`),
    "}",
    "",
  ].join("\n");
}

function viewTypeErrors(
  program: ts.Program,
  shims: readonly HandlerShim[],
  cwd: string,
  viewsDir: string,
): string[] {
  return shims.flatMap(({ rel, outBase }) => {
    const source = program.getSourceFile(outBase + ".ts");
    if (source === undefined) return [];
    const view = path.relative(cwd, path.join(viewsDir, rel));
    const diagnostics = [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ];
    return diagnostics.map(
      ({ code, messageText }) =>
        `${view}: error TS${code}: ${ts.flattenDiagnosticMessageText(messageText, "\n")}`,
    );
  });
}

function emitViews(program: ts.Program, host: ts.CompilerHost, outViews: string): void {
  const emitResult = program.emit(
    undefined,
    (fileName, ...rest) => {
      if (path.resolve(fileName).startsWith(outViews + path.sep)) host.writeFile(fileName, ...rest);
    },
    undefined,
    undefined,
    { before: [tseLookupTransformer] },
  );
  if (emitResult.emitSkipped) {
    const diagnostics = remapProgramDiagnostics(program, [
      ...ts.getPreEmitDiagnostics(program),
      ...emitResult.diagnostics,
    ]);
    const formatted = ts.formatDiagnostics(ts.sortAndDeduplicateDiagnostics(diagnostics), host);
    throw new Error(`view emit failed:\n${formatted}`);
  }
}

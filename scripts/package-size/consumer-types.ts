import { spawn } from "node:child_process";
import * as fs from "node:fs";
import { isBuiltin } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript/ast";
import { createFileSystemLayer } from "typescript/fs";
import {
  ModuleKind,
  ModuleResolutionKind,
  SymbolFlags,
  type RawCompilerOptions,
} from "typescript/sync";
import { parseSource, tsApi } from "../../packages/parity/lib/parse-source.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * The newest standard library, and the one `trails new` writes into an app.
 * Both add the DOM, which the packages for the browser name.
 */
export const LIBS: Readonly<Record<string, readonly string[]>> = {
  esnext: ["ESNext", "ESNext.Temporal", "DOM", "DOM.Iterable"],
  "generated app": ["ES2022", "ESNext.Temporal", "DOM", "DOM.Iterable"],
};

/** Tools whose exports serve this workspace; an app runs their commands and imports nothing. */
export const TOOLS: ReadonlySet<string> = new Set(["@blazetrails/parity"]);

export interface Manifest {
  name: string;
  private?: boolean;
  types?: string;
  exports?: unknown;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

const JS_EXTENSION = /\.([cm]?)js$/;
const DECLARATION = /\.d\.[cm]?ts$/;

/** The file TypeScript reads for an `exports` value, or null when the value names no module. */
function typesTarget(value: unknown): string | null {
  if (typeof value === "string") {
    if (JS_EXTENSION.test(value)) return value.replace(JS_EXTENSION, ".d.$1ts");
    return /\.[cm]?ts$|\/\*$/.test(value) ? value : null;
  }
  if (value === null || typeof value !== "object") return null;
  const conditions = value as Record<string, unknown>;
  if ("types" in conditions) return typesTarget(conditions.types);
  for (const condition of Object.values(conditions)) {
    const target = typesTarget(condition);
    if (target !== null) return target;
  }
  return null;
}

/** The `exports` key Node picks for `subpath`: the exact one, else the pattern with the longest prefix. */
function matchingKey(subpath: string, keys: readonly string[]): string | undefined {
  if (keys.includes(subpath)) return subpath;
  return keys
    .filter((key) => {
      const [prefix, suffix] = key.split("*");
      return suffix !== undefined && subpath.startsWith(prefix) && subpath.endsWith(suffix);
    })
    .sort((a, b) => b.indexOf("*") - a.indexOf("*") || b.length - a.length)[0];
}

/** A package's `exports` as a map of subpaths, whichever form the manifest writes. */
function exportsMap({ types, exports = { types } }: Manifest): Record<string, unknown> {
  if (exports === null || typeof exports !== "object") return { ".": exports };
  const subpaths = Object.keys(exports).some((key) => key.startsWith("."));
  return subpaths ? (exports as Record<string, unknown>) : { ".": exports };
}

/**
 * The exports a manifest writes as a plain path that reach JS with no
 * declaration beside it. Importing one is an error in a strict app (TS7016),
 * not a silent `any`.
 */
export function untypedExports(dir: string, manifest: Manifest): string[] {
  return Object.entries(exportsMap(manifest)).flatMap(([key, value]) => {
    if (typeof value !== "string") return [];
    const files = value.includes("*")
      ? fs.globSync(path.normalize(value).replace("*", "**/*"), { cwd: dir })
      : [value];
    const untyped = files.some(
      (file) =>
        JS_EXTENSION.test(file) &&
        !fs.existsSync(path.join(dir, file.replace(JS_EXTENSION, ".d.$1ts"))),
    );
    return untyped ? [key] : [];
  });
}

/** The files TypeScript reads for what a package's `exports` let an app import. */
export function entryDeclarations(dir: string, manifest: Manifest): string[] {
  const map = exportsMap(manifest);
  const keys = Object.keys(map);
  const untyped = untypedExports(dir, manifest);
  const files = new Set<string>();
  for (const [key, value] of Object.entries(map)) {
    const target = typesTarget(value);
    if (target === null) continue;
    const [prefix, suffix] = path.normalize(target).split("*");
    if (suffix === undefined) {
      if (untyped.includes(key)) continue;
      files.add(path.join(dir, prefix));
      continue;
    }
    for (const file of fs.globSync(`${prefix}**/*${suffix}`, { cwd: dir })) {
      if (!DECLARATION.test(file)) continue;
      const star = file.slice(prefix.length, file.length - suffix.length);
      const subpath = key.replace("*", star.replace(/\.d\.([cm]?)ts$/, ".$1js"));
      if (matchingKey(subpath, keys) === key) files.add(path.join(dir, file));
    }
  }
  return [...files].sort();
}

function packageName(specifier: string): string {
  return specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");
}

const RESOLUTION: RawCompilerOptions = {
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
};

const resolver = memo(() => tsApi().createModuleResolver(RESOLUTION));

type Resolution = ReturnType<ReturnType<typeof resolver>["resolveModuleName"]>["resolvedModule"];

const resolutions = new Map<string, Resolution>();

/** Each answer is a request to the compiler, and many files name the same relative module. */
function resolve(specifier: string, file: string): Resolution {
  const dir = path.dirname(file);
  const key = /^\.\.?\//.test(specifier) ? path.resolve(dir, specifier) : `${dir}\0${specifier}`;
  if (!resolutions.has(key))
    resolutions.set(
      key,
      resolver().resolveModuleName(specifier, dir, ModuleKind.ESNext).resolvedModule,
    );
  return resolutions.get(key);
}

/** The modules `text` names: its imports in source order, then those it augments. */
function importedModules(file: string, text: string): string[] {
  const { imports, moduleAugmentations } = parseSource(file, text);
  return [...[...imports].sort((a, b) => a.pos - b.pos), ...moduleAugmentations]
    .filter(ts.isStringLiteralLikeNode)
    .map((name) => name.text);
}

const NODE_TYPES = "@types/node";
const TYPE_ROOTS = path.join(REPO_ROOT, "packages/activerecord/node_modules/@types");

/** The one range every package that needs `@types/node` declares. */
export const NODE_TYPES_RANGE = "^26.0.0";

/** The names `@types/node` declares globally and no `lib` of {@link LIBS} does. */
export const nodeGlobals = memo((): ReadonlySet<string> => {
  const globals = (types: string[]): Set<string> => {
    const file = "/globals.d.ts";
    const snapshot = tsApi().createSnapshot({
      fileSystem: createFileSystemLayer([[file, ""]]),
      createPrograms: [
        {
          rootFiles: [file],
          compilerOptions: { ...RESOLUTION, lib: [...LIBS.esnext], types, typeRoots: [TYPE_ROOTS] },
        },
      ],
    });
    const symbols = snapshot.operation.createdPrograms[0]
      .getProject()
      .checker.getSymbolsInScope(
        { document: file, position: 0 },
        SymbolFlags.Type | SymbolFlags.Value | SymbolFlags.Namespace,
      );
    snapshot.dispose();
    return new Set(symbols.map(({ name }) => name));
  };
  const standard = globals([]);
  return new Set([...globals(["node"])].filter((name) => !standard.has(name)));
});

function memo<T>(compute: () => T): () => T {
  let value: { is: T } | undefined;
  return () => (value ??= { is: compute() }).is;
}

/** Whether a declaration file names a global that only `@types/node` declares. */
export function namesNodeGlobal(file: string, text: string): boolean {
  if (/^\/\/\/\s*<reference\s+types=["']node["']/m.test(text)) return true;
  const globals = nodeGlobals();
  if (![...new Set(text.match(/[A-Za-z_$][\w$]*/g))].some((word) => globals.has(word)))
    return false;
  const source = parseSource(file, text);
  const declared = new Set<string>();
  const used = new Set<string>();
  const leftmost = (name: ts.EntityName | ts.Expression): void => {
    if (ts.isQualifiedName(name)) leftmost(name.left);
    else if (ts.isPropertyAccessExpression(name)) leftmost(name.expression);
    else if (ts.isIdentifier(name)) used.add(name.text);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node)) leftmost(node.typeName);
    else if (ts.isTypeQueryNode(node) && !ts.isImportTypeNode(node.exprName))
      leftmost(node.exprName);
    else if (ts.isExpressionWithTypeArguments(node)) leftmost(node.expression);
    else if (
      (ts.isDeclarationStatement(node) && !ts.isExportAssignment(node)) ||
      ts.isVariableDeclaration(node) ||
      ts.isImportClause(node) ||
      ts.isImportSpecifier(node) ||
      ts.isNamespaceImport(node) ||
      ts.isTypeParameterDeclaration(node)
    ) {
      const name = ts.getNameOfDeclaration(node);
      if (name && ts.isIdentifier(name)) declared.add(name.text);
    }
    node.forEachChild(visit);
  };
  visit(source);
  return [...used].some((name) => globals.has(name) && !declared.has(name));
}

/** What is wrong with how `manifest` declares `@types/node`; `use` is the first file that needs it. */
export function nodeTypesFault(manifest: Manifest, use: string | undefined): string | null {
  const range = manifest.peerDependencies?.[NODE_TYPES];
  if (use === undefined) {
    return range === undefined
      ? null
      : `${manifest.name} declares a ${NODE_TYPES} peer that none of its types need`;
  }
  if (range === NODE_TYPES_RANGE && manifest.peerDependenciesMeta?.[NODE_TYPES]?.optional) {
    return null;
  }
  return `${path.relative(REPO_ROOT, use)}: ${manifest.name} ships types that need Node's, so its package.json declares ${NODE_TYPES} "${NODE_TYPES_RANGE}" as an optional peer`;
}

/**
 * Each module that `entries`, or a file they reach by relative import, names
 * and an app may lack, with the first file naming it: a package `manifest`
 * does not declare, or a relative path that leaves the package. The workspace
 * resolves the first through devDependencies or the root; an app that lacks it
 * gets `any`, silently. A module typed by `@types/x` needs `@types/x` declared
 * as well. A file that names a Node builtin or global needs `@types/node`,
 * whatever the manifest says: {@link nodeTypesFault} judges that one.
 */
export function undeclaredImports(
  dir: string,
  manifest: Manifest,
  entries: readonly string[],
): Map<string, string> {
  const declared = new Set([
    manifest.name,
    ...Object.keys({
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    }),
  ]);
  const undeclared = new Map<string, string>();
  const seen = new Set<string>();
  const files = new Set(entries);
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    if (!undeclared.has(NODE_TYPES) && namesNodeGlobal(file, text))
      undeclared.set(NODE_TYPES, file);
    for (const specifier of importedModules(file, text)) {
      if (/^[.#]/.test(specifier)) {
        const reached = resolve(specifier, file)?.resolvedFileName;
        if (reached === undefined) continue;
        if (path.relative(dir, reached).startsWith("..")) undeclared.set(specifier, file);
        else files.add(reached);
        continue;
      }
      if (seen.has(specifier)) continue;
      seen.add(specifier);
      const name = packageName(specifier);
      if (isBuiltin(specifier)) {
        if (!undeclared.has(NODE_TYPES)) undeclared.set(NODE_TYPES, file);
        continue;
      }
      if (!declared.has(name)) {
        if (!undeclared.has(name)) undeclared.set(name, file);
        continue;
      }
      const types = resolve(specifier, file)?.packageId?.name;
      if (types?.startsWith("@types/") && !declared.has(types) && !undeclared.has(types)) {
        undeclared.set(types, file);
      }
    }
  }
  return undeclared;
}

/**
 * Compiles `files` with `skipLibCheck: false`; answers `tsc`'s output, empty
 * when clean. The repo and generated apps set it `true`, which hides an error
 * inside a declaration file and types what it names as `any`.
 */
export async function compile(files: readonly string[], lib: readonly string[]): Promise<string> {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "package-types-"));
  try {
    const tsconfig = path.join(work, "tsconfig.json");
    const compilerOptions = {
      target: "ES2022",
      lib,
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      types: ["node"],
      typeRoots: [TYPE_ROOTS],
    };
    fs.writeFileSync(tsconfig, JSON.stringify({ compilerOptions, files }));
    const tsc = path.join(REPO_ROOT, "node_modules/.bin/tsc");
    const child = spawn(tsc, ["-p", tsconfig, "--pretty", "false"], { cwd: REPO_ROOT });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    return code === 0 ? "" : output || `tsc exited ${code}`;
  } finally {
    fs.rmSync(work, { recursive: true });
  }
}

async function each<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  const work = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
  };
  await Promise.all(Array.from({ length: limit }, work));
}

async function main(): Promise<void> {
  const packages = path.join(REPO_ROOT, "packages");
  const entries = new Map<string, string[]>();
  const skipped: string[] = [];
  const untyped: string[] = [];
  const errors: string[] = [];
  for (const name of fs.readdirSync(packages).sort()) {
    const dir = path.join(packages, name);
    if (!fs.existsSync(path.join(dir, "package.json"))) continue;
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "package.json"), "utf8"),
    ) as Manifest;
    if (manifest.private) continue;
    untyped.push(
      ...untypedExports(dir, manifest).map((key) => path.posix.join(manifest.name, key)),
    );
    const files = TOOLS.has(manifest.name) ? [] : entryDeclarations(dir, manifest);
    if (files.length === 0) {
      skipped.push(manifest.name);
      continue;
    }
    const missing = files.filter((file) => !fs.existsSync(file));
    if (missing.length > 0) {
      errors.push(`${manifest.name}: no such file: ${path.relative(REPO_ROOT, missing[0])}`);
      continue;
    }
    entries.set(manifest.name, files);
    const undeclared = undeclaredImports(dir, manifest, files);
    const fault = nodeTypesFault(manifest, undeclared.get(NODE_TYPES));
    if (fault !== null) errors.push(fault);
    undeclared.delete(NODE_TYPES);
    for (const [module, file] of undeclared) {
      errors.push(
        `${path.relative(REPO_ROOT, file)}: ${manifest.name} ships types that import "${module}", which its package.json does not declare as a dependency or peer, or which is outside the package`,
      );
    }
  }
  const all = [...entries.values()].flat();
  const programs = [
    ...Object.entries(LIBS).map(([lib, libs]) => ({
      name: `every package, ${lib}`,
      files: all,
      libs,
    })),
    ...[...entries].map(([name, files]) => ({ name: `${name} alone`, files, libs: LIBS.esnext })),
  ];
  await each(programs, Math.min(os.availableParallelism(), 8), async ({ name, files, libs }) => {
    const output = await compile(files, libs);
    if (output !== "") errors.push(`shipped declarations do not compile (${name}):\n${output}`);
  });
  console.log(`checked ${all.length} files of ${entries.size} packages`);
  console.log(`packages not checked: ${skipped.join(", ")}`);
  console.log(`exports with no declarations: ${untyped.join(", ")}`);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

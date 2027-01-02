import * as ts from "./ts-ast.js";
import { underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { walk, type ClassInfo, type WalkOptions } from "./walker.js";
import { localNameOf, type ConstantTableRow, type ConstantTableRows } from "./constant-table.js";
import { resolveAssociationTarget } from "./resolve-target.js";
import { isAssociationCall } from "./inherited-declarations.js";
import { classKeyFile, classKeyName, shortestClassKey } from "./transitive-extends-walker.js";

export interface Namespaces {
  constantTable?: ConstantTableRows;
  root?: string;
}

const slashed = (file: string): string => file.replace(/\\/g, "/");

const directoryOf = (file: string): string => file.slice(0, Math.max(file.lastIndexOf("/"), 0));

function constantPath(
  { constantTable = new Map(), root }: Namespaces,
  file: string,
  className?: string,
): string | undefined {
  for (const [cpath, row] of constantTable) {
    if (row?.fileName !== file) continue;
    if (className === undefined || localNameOf(row) === className) return underscore(cpath);
  }
  if (root === undefined || !slashed(file).startsWith(`${slashed(root)}/`)) return undefined;
  const [, dir, path] =
    /^(?:.*?\/)??app\/(?!app\/)([^/]+)\/(?:concerns\/)?(.+?)\.[cm]?tsx?$/.exec(
      slashed(file).slice(root.length + 1),
    ) ?? [];
  return dir === "assets" || dir === "javascript" ? undefined : path?.replace(/-/g, "_");
}

/** @noRailsEquivalent PERMANENT */
export function registryConstant(name: string): string {
  return name.replaceAll("_", "").toLowerCase();
}

const registryTables = new WeakMap<
  ReadonlySet<string>,
  { defaultModels?: ReadonlySet<string>; root?: string; size: number; rows: ConstantTableRows }
>();

/** @noRailsEquivalent PERMANENT */
export function registryTable(
  modelRegistry: ReadonlySet<string>,
  defaultModels?: ReadonlySet<string>,
  root?: string,
): ConstantTableRows {
  const { size } = modelRegistry;
  const built = registryTables.get(modelRegistry);
  if (built?.size === size && built.defaultModels === defaultModels && built.root === root) {
    return built.rows;
  }
  const nested: [string, ConstantTableRow][] = [];
  const unrooted: [string, ConstantTableRow][] = [];
  const autoloaded: [string, ConstantTableRow][] = [];
  for (const key of [...modelRegistry].sort((a, b) => b.length - a.length)) {
    const [fileName, className] = [classKeyFile(key), classKeyName(key)];
    const exportName = defaultModels?.has(key) ? "default" : className;
    const loaded = constantPath({ root }, fileName);
    const under = root === undefined ? "" : `${slashed(root)}/`;
    const path = (
      loaded ?? slashed(fileName).slice(slashed(fileName).startsWith(under) ? under.length : 0)
    )
      .replace(/\.[cm]?tsx?$/, "")
      .replace(loaded === undefined ? /^(?:.*\/)?(?:lib|models)\// : "", "")
      .replaceAll("-", "_");
    const cpath = (directory: string): string =>
      registryConstant([...directory.split("/"), className].filter(Boolean).join("::"));
    const row = { fileName, exportName, className };
    nested.push([cpath(path), row]);
    (loaded === undefined ? unrooted : autoloaded).push([cpath(directoryOf(path)), row]);
  }
  const rows = new Map([...nested, ...unrooted, ...autoloaded]);
  registryTables.set(modelRegistry, { defaultModels, root, size, rows });
  return rows;
}

function topLevel(named: readonly string[]): string | undefined {
  return shortestClassKey(
    named.filter((key) => {
      const root = `${directoryOf(slashed(classKeyFile(key)))}/`;
      return named.every((other) => slashed(classKeyFile(other)).startsWith(root));
    }),
  );
}

/** @noRailsEquivalent PERMANENT */
export function computeType(
  modelRegistry: ReadonlySet<string>,
  fileName: string,
  typeName: string,
  namespaces: Namespaces,
): string | undefined {
  const autoloaded = new Map<string, string>();
  const named: string[] = [];
  for (const key of modelRegistry) {
    if (classKeyName(key) !== typeName) continue;
    const path = constantPath(namespaces, classKeyFile(key), typeName);
    if (path === undefined) named.push(key);
    else autoloaded.set(key, directoryOf(path));
  }
  let namespace = slashed(fileName).replace(/\.[cm]?tsx?$/, "");
  while (namespace.includes("/")) {
    const found = named.filter((key) => directoryOf(slashed(classKeyFile(key))) === namespace);
    if (found.length > 0) return shortestClassKey(found);
    namespace = directoryOf(namespace);
  }
  for (let path = constantPath(namespaces, fileName) ?? ""; ; path = directoryOf(path)) {
    const found = [...autoloaded.keys()].filter((key) => autoloaded.get(key) === path);
    if (found.length > 0) return shortestClassKey(found);
    if (path === "") break;
  }
  if (named.length < 2) return named[0];
  return topLevel(named);
}

/** @noRailsEquivalent PERMANENT */
export function selfNamedTargets(
  classes: readonly ClassInfo[],
  fileName: string,
  modelRegistry: ReadonlySet<string>,
  defaultModels: ReadonlySet<string> = new Set(),
  namespaces: Namespaces = {},
): Map<string, string> {
  const targets = new Map<string, string>();
  for (const info of classes) {
    const named = [...modelRegistry].filter((key) => classKeyName(key) === info.name);
    const pathOf = (key: string): string | undefined =>
      constantPath(namespaces, classKeyFile(key), info.name);
    const top =
      named.find((key) => pathOf(key) === underscore(info.name)) ??
      topLevel(named.filter((key) => pathOf(key) === undefined));
    if (top === undefined || classKeyFile(top) === fileName) continue;
    const root = directoryOf(slashed(classKeyFile(top)));
    const modelDirectories = [...modelRegistry].map((key) =>
      directoryOf(slashed(classKeyFile(key))),
    );
    if (/\/app\/models\/./u.test(root)) continue;
    if (modelDirectories.some((directory) => root.startsWith(`${directory}/`))) continue;
    const path = JSON.stringify(computeRelativeImport(fileName, classKeyFile(top)));
    const klass = `import(${path}).${defaultModels.has(top) ? "default" : info.name}`;
    for (const call of info.calls) {
      if (!isAssociationCall(call) || call.options["polymorphic"] === "true") continue;
      if (resolveAssociationTarget(call) === info.name) {
        targets.set(`${info.name}#${call.name}`, klass);
      }
    }
  }
  return targets;
}

export function resolveAutoImports(
  originalText: string,
  fileName: string,
  modelRegistry: ReadonlySet<string>,
  options: WalkOptions,
  defaultModels: ReadonlySet<string> = new Set(),
  associationTargets?: ReadonlyMap<string, string>,
  namespaces: Namespaces = {},
): string[] {
  using retained = ts.tsParser().createSourceFile(fileName, originalText);
  const sf = retained.sourceFile;
  const classes = walk(sf, options);

  const neededNames = new Set<string>();
  for (const info of classes) collectTargetNames(info, neededNames, associationTargets);

  if (neededNames.size === 0) return [];

  const inScope = collectNamesInScope(sf);
  const imports: string[] = [];

  for (const name of neededNames) {
    if (inScope.has(name)) continue;
    const key = computeType(modelRegistry, fileName, name, namespaces);
    if (key === undefined) continue;
    const relativePath = computeRelativeImport(fileName, classKeyFile(key));
    const binding = defaultModels.has(key) ? name : `{ ${name} }`;
    imports.push(`import type ${binding} from "${relativePath}";`);
  }

  imports.sort((a, b) => a.localeCompare(b));

  return imports;
}

function collectTargetNames(
  info: ClassInfo,
  out: Set<string>,
  associationTargets: ReadonlyMap<string, string> | undefined,
): void {
  for (const call of info.calls) {
    if (
      call.kind === "hasMany" ||
      call.kind === "hasAndBelongsToMany" ||
      call.kind === "belongsTo" ||
      call.kind === "hasOne"
    ) {
      const assocCall = call;
      if (associationTargets?.has(`${info.name}#${call.name}`)) continue;
      if (call.kind !== "belongsTo" || assocCall.options["polymorphic"] !== "true")
        out.add(resolveAssociationTarget(assocCall));
    }
  }
}

function collectNamesInScope(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>();

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause) {
      const clause = stmt.importClause;
      if (clause.name) names.add(clause.name.text);
      if (clause.namedBindings) {
        if (ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) {
            names.add(el.name.text);
          }
        } else if (ts.isNamespaceImport(clause.namedBindings)) {
          names.add(clause.namedBindings.name.text);
        }
      }
      continue;
    }

    if (ts.isImportEqualsDeclaration(stmt)) {
      names.add(stmt.name.text);
      continue;
    }

    if (
      (ts.isClassDeclaration(stmt) ||
        ts.isInterfaceDeclaration(stmt) ||
        ts.isTypeAliasDeclaration(stmt) ||
        ts.isEnumDeclaration(stmt)) &&
      stmt.name
    ) {
      names.add(stmt.name.text);
    }
  }

  return names;
}

export function computeRelativeImport(fromFile: string, toFile: string): string {
  const absolute = (file: string): string =>
    /^([A-Za-z]:)?[\\/]/.test(file) ? file : File.expandPath(file);
  const fromPath = absolute(fromFile);
  const toPath = absolute(toFile);
  const windows = /^[A-Za-z]:|\\/.test(fromPath) || /^[A-Za-z]:|\\/.test(toPath);
  const key = (segment: string): string => (windows ? segment.toLowerCase() : segment);
  const split = (file: string): [string, string[]] => {
    const slashed = file.replace(/\\/g, "/");
    const root = windows ? (/^(\/\/[^/]+\/[^/]+|[A-Za-z]:)/.exec(slashed)?.[0] ?? "") : "";
    const segments: string[] = [];
    for (const segment of slashed.slice(root.length).split("/")) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") segments.pop();
      else segments.push(segment);
    }
    return [root, segments];
  };
  const [fromRoot, fromSegments] = split(fromPath);
  const [toRoot, to] = split(toPath);
  if (key(fromRoot) !== key(toRoot)) return `./${toRoot}/${to.join("/")}`.replace(/\.tsx?$/, ".js");
  const fromDir = fromSegments.slice(0, -1);
  let common = 0;
  while (
    common < fromDir.length &&
    common < to.length - 1 &&
    key(fromDir[common]) === key(to[common])
  ) {
    common++;
  }
  let rel = [...fromDir.slice(common).map(() => ".."), ...to.slice(common)].join("/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  rel = rel.replace(/\.tsx?$/, ".js");
  return rel;
}

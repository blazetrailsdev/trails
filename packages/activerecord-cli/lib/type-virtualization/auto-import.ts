import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";
import { walk, type ClassInfo, type WalkOptions } from "./walker.js";
import { resolveAssociationTarget } from "./resolve-target.js";
import { classKey, resolveModel } from "./transitive-extends-walker.js";

export function resolveAutoImports(
  originalText: string,
  fileName: string,
  modelRegistry: ReadonlyMap<string, string>,
  options: WalkOptions,
  defaultModels: ReadonlySet<string> = new Set(),
  associationTargets?: ReadonlyMap<string, string>,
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
    const targetPath = resolveModel(modelRegistry, fileName, name);
    if (!targetPath) continue;
    const relativePath = computeRelativeImport(fileName, targetPath);
    const binding = defaultModels.has(classKey(targetPath, name)) ? name : `{ ${name} }`;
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

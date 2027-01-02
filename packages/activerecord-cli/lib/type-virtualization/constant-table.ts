import * as ts from "./ts-ast.js";
import { camelize, demodulize, singularize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { AR_BASE, stripQuotes } from "./resolve-target.js";
import { isAssociationCall, type Reflection } from "./inherited-declarations.js";
import { classKey, classKeyName } from "./transitive-extends-walker.js";
import type { AssociationCall, ClassInfo } from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export type ConstantTableRows = Map<string, ConstantTableRow | null>;

/** @noRailsEquivalent PERMANENT */
export interface ConstantTableRow {
  fileName: string;
  exportName: string;
  className?: string;
}

/** @noRailsEquivalent PERMANENT */
export function localNameOf({ className, exportName }: ConstantTableRow): string {
  return className ?? exportName;
}

/** @noRailsEquivalent PERMANENT */
export function withRenamedModels(
  rows: ConstantTableRows,
  renamedModels: ReadonlyMap<string, string>,
): ConstantTableRows {
  const renamed = (row: ConstantTableRow): ConstantTableRow => {
    const key = renamedModels.get(classKey(row.fileName, row.exportName));
    return key === undefined ? row : { ...row, className: classKeyName(key) };
  };
  return new Map([...rows].map(([cpath, row]) => [cpath, row && renamed(row)]));
}

/** @noRailsEquivalent PERMANENT */
export const CONSTANT_TABLE = /\/\.trails\/autoload\/[^/]+\/constants\.generated\.d\.ts$/u;

const TABLE_MODULE = "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export function readConstantTable(
  sf: ts.SourceFile,
  rows: ConstantTableRows | undefined,
): ConstantTableRows | undefined {
  if (!CONSTANT_TABLE.test(sf.fileName)) return rows;
  const dir = File.dirname(sf.fileName);
  const out = rows ?? new Map();
  for (const stmt of sf.statements) {
    if (!ts.isModuleDeclaration(stmt) || !ts.isStringLiteral(stmt.name)) continue;
    if (stmt.name.text !== TABLE_MODULE || !stmt.body || !ts.isModuleBlock(stmt.body)) continue;
    for (const decl of stmt.body.statements) {
      if (!ts.isInterfaceDeclaration(decl) || decl.name.text !== "ConstantTable") continue;
      for (const member of decl.members) {
        if (!ts.isPropertySignatureDeclaration(member) || !ts.isStringLiteral(member.name))
          continue;
        const type = member.type;
        if (type?.kind === ts.SyntaxKind.ObjectKeyword) {
          out.set(member.name.text, null);
          continue;
        }
        if (!type || !ts.isImportTypeNode(type) || !type.isTypeOf) continue;
        const arg = type.argument;
        if (!ts.isLiteralTypeNode(arg) || !ts.isStringLiteral(arg.literal)) continue;
        if (!type.qualifier || !ts.isIdentifier(type.qualifier)) continue;
        out.set(member.name.text, {
          fileName: File.expandPath(arg.literal.text.replace(/\.js$/, ".ts"), dir),
          exportName: type.qualifier.text,
        });
      }
    }
  }
  return out;
}

/** @noRailsEquivalent PERMANENT */
export function computeType(
  rows: ConstantTableRows,
  name: string,
  typeName: string,
): string | undefined {
  if (typeName.startsWith("::")) {
    return rows.has(typeName.slice(2)) ? typeName.slice(2) : undefined;
  }
  const candidates: string[] = [];
  for (const match of name.matchAll(/::|$/g)) {
    candidates.unshift(`${name.slice(0, match.index)}::${typeName}`);
  }
  candidates.push(typeName);
  return candidates.find((candidate) => rows.has(candidate));
}

/** @noRailsEquivalent PERMANENT */
export function cpathOf(rows: ConstantTableRows, file: string, name: string): string | undefined {
  return [...rows]
    .filter(([, row]) => row?.fileName === file && localNameOf(row) === name)
    .at(-1)?.[0];
}

/** @noRailsEquivalent PERMANENT */
function _klass(
  rows: ConstantTableRows,
  owner: string,
  className: string,
  isModel: (fileName: string, exportName: string) => boolean,
): string | undefined {
  const top = rows.get(className);
  if (demodulize(owner) === className && top != null && isModel(top.fileName, localNameOf(top))) {
    return className;
  }
  return computeType(rows, owner, className);
}

/** @noRailsEquivalent PERMANENT */
function deriveClassName(name: string, collection: boolean): string {
  return camelize(collection ? singularize(name) : name);
}

/** @noRailsEquivalent PERMANENT */
export function constantTableTargets(
  rows: ConstantTableRows,
  fileName: string,
  classes: readonly Pick<ClassInfo, "name" | "calls">[],
  relativeImport: (from: string, to: string) => string,
  isModel: (fileName: string, exportName: string) => boolean,
  reflections?: (fileName: string, exportName: string) => readonly Reflection[] | undefined,
  targets = new Map<string, string>(),
  constantize: (className: string) => string = (className) => className,
): Map<string, string> {
  const throughs: { name: string; through: string; source: string }[] = [];
  const reflectOnAssociation = (owner: string, name: string): Reflection | undefined => {
    const row = rows.get(owner)!;
    return reflections?.(row.fileName, localNameOf(row))?.find(({ call }) => call.name === name);
  };
  const classNameOf = (
    owner: string,
    call: AssociationCall,
    seen: readonly AssociationCall[],
  ): string | undefined => {
    if (seen.includes(call) || call.options["polymorphic"] === "true") return undefined;
    const { through, source } = call.options;
    const explicit = call.options["className"] ?? (through && call.options["sourceType"]);
    if (explicit) return stripQuotes(explicit);
    if (!through) {
      const collection = call.kind === "hasMany" || call.kind === "hasAndBelongsToMany";
      return deriveClassName(call.name, collection);
    }
    const reflection = reflectOnAssociation(owner, stripQuotes(through));
    const klass = reflection && klassOf(reflection, [...seen, call]);
    if (!klass) return undefined;
    const names = source ? [stripQuotes(source)] : [singularize(call.name), call.name];
    const name = names.find((n) => reflectOnAssociation(klass, n));
    const found = name && reflectOnAssociation(klass, name);
    const from = found && cpathOf(rows, found.fileName, found.className);
    return from ? classNameOf(from, found.call, [...seen, call]) : undefined;
  };
  const klassOf = (
    { fileName, className, call }: Reflection,
    seen: readonly AssociationCall[] = [],
  ): string | undefined => {
    const owner = cpathOf(rows, fileName, className);
    const name = owner && classNameOf(owner, call, seen);
    const cpath = owner && name ? _klass(rows, owner, constantize(name), isModel) : undefined;
    const row = cpath === undefined ? null : rows.get(cpath);
    return row != null && isModel(row.fileName, localNameOf(row)) ? cpath : undefined;
  };
  const reflectionNamed = (file: string, owner: string, names: string[]) =>
    names
      .map((name) => reflections?.(file, owner)?.find(({ call }) => call.name === name))
      .find((reflection) => reflection !== undefined);
  const isUnresolved = (reflection: Reflection, seen: readonly AssociationCall[] = []): boolean => {
    const { call } = reflection;
    const { through, source, className, sourceType, polymorphic } = call.options;
    if (seen.includes(call) || polymorphic === "true" || call.klass !== undefined) return false;
    if (klassOf(reflection) !== undefined) return false;
    const explicit = className ?? (through && sourceType);
    if (explicit) return stripQuotes(explicit).includes("::");
    if (!through) return false;
    const via = reflectionNamed(reflection.fileName, reflection.className, [stripQuotes(through)]);
    if (via === undefined) return false;
    if (isUnresolved(via, [...seen, call])) return true;
    const row = rows.get(klassOf(via) ?? "");
    if (row == null) return false;
    const names = source ? [stripQuotes(source)] : [singularize(call.name), call.name];
    const found = reflectionNamed(row.fileName, localNameOf(row), names);
    return found !== undefined && isUnresolved(found, [...seen, call]);
  };
  for (const info of classes) {
    for (const call of info.calls) {
      if (!isAssociationCall(call)) continue;
      const name = `${info.name}#${call.name}`;
      if (targets.has(name)) continue;
      if (call.options["through"] && isUnresolved({ fileName, className: info.name, call })) {
        targets.set(name, AR_BASE);
        continue;
      }
      if (cpathOf(rows, fileName, info.name) === undefined) continue;
      const { through, source, className, sourceType } = call.options;
      const cpath = klassOf({ fileName, className: info.name, call });
      if (cpath !== undefined) {
        const row = rows.get(cpath)!;
        targets.set(
          name,
          `import(${JSON.stringify(relativeImport(fileName, row.fileName))}).${row.exportName}`,
        );
      } else if (through && source && !className && !sourceType) {
        throughs.push({
          name,
          through: `${info.name}#${stripQuotes(through)}`,
          source: JSON.stringify(stripQuotes(source)),
        });
      }
    }
  }
  for (let size = -1; size !== targets.size;) {
    size = targets.size;
    for (const { name, through, source } of throughs) {
      const model = targets.get(through);
      if (model === undefined || targets.has(name)) continue;
      const target = `NonNullable<Awaited<${model}[${source}]>>`;
      targets.set(name, `(${target} extends (infer R)[] ? R : ${target})`);
    }
  }
  return targets;
}

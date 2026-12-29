import * as ts from "./ts-ast.js";
import { camelize, demodulize, singularize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { stripQuotes } from "./resolve-target.js";
import { isAssociationCall, type Reflection } from "./state-machines.js";
import type { AssociationCall, ClassInfo } from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export type ConstantTableRows = Map<string, { fileName: string; exportName: string } | null>;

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
function _klass(
  rows: ConstantTableRows,
  owner: string,
  className: string,
  isModel: (fileName: string, exportName: string) => boolean,
): string | undefined {
  const top = rows.get(className);
  if (demodulize(owner) === className && top != null && isModel(top.fileName, top.exportName)) {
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
  classes: readonly ClassInfo[],
  relativeImport: (from: string, to: string) => string,
  isModel: (fileName: string, exportName: string) => boolean,
  reflections?: (fileName: string, exportName: string) => readonly Reflection[] | undefined,
): Map<string, string> {
  const targets = new Map<string, string>();
  const throughs: { name: string; through: string; source: string }[] = [];
  const cpathOf = (file: string, name: string): string | undefined =>
    [...rows].filter(([, row]) => row?.fileName === file && row.exportName === name).at(-1)?.[0];
  const reflectOnAssociation = (owner: string, name: string): Reflection | undefined => {
    const row = rows.get(owner)!;
    return reflections?.(row.fileName, row.exportName)?.find(({ call }) => call.name === name);
  };
  const klassOf = (
    owner: string | undefined,
    call: AssociationCall,
    seen: readonly AssociationCall[] = [],
  ): string | undefined => {
    if (owner === undefined || seen.includes(call)) return undefined;
    if (call.options["polymorphic"] === "true") return undefined;
    const { through, source } = call.options;
    const explicit = call.options["className"] ?? (through && call.options["sourceType"]);
    if (through && !explicit) {
      const klassNamed = (from: string, name: string): string | undefined => {
        const reflection = reflectOnAssociation(from, name);
        if (reflection === undefined) return undefined;
        const { fileName, className, call: found } = reflection;
        return klassOf(cpathOf(fileName, className), found, [...seen, call]);
      };
      const klass = klassNamed(owner, stripQuotes(through));
      if (klass === undefined) return undefined;
      const names = source ? [stripQuotes(source)] : [singularize(call.name), call.name];
      const name = names.find((n) => reflectOnAssociation(klass, n));
      return name && klassNamed(klass, name);
    }
    const className = explicit
      ? stripQuotes(explicit)
      : deriveClassName(call.name, call.kind === "hasMany" || call.kind === "hasAndBelongsToMany");
    const cpath = _klass(rows, owner, className, isModel);
    const row = cpath === undefined ? null : rows.get(cpath);
    return row != null && isModel(row.fileName, row.exportName) ? cpath : undefined;
  };
  for (const info of classes) {
    const owner = cpathOf(fileName, info.name);
    if (owner === undefined) continue;
    for (const call of info.calls) {
      if (!isAssociationCall(call)) continue;
      const name = `${info.name}#${call.name}`;
      const { through, source, className, sourceType } = call.options;
      const cpath = klassOf(owner, call);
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

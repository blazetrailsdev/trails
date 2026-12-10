import * as ts from "typescript/ast";
import { classify } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { stripQuotes } from "./resolve-target.js";
import type { ClassInfo } from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export type ConstantTableRows = Map<string, { fileName: string; exportName: string }>;

const TABLE_MODULE = "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export function readConstantTable(
  sf: ts.SourceFile,
  rows: ConstantTableRows | undefined,
): ConstantTableRows | undefined {
  if (!/\/\.trails\/autoload\/[^/]+\/constants\.generated\.d\.ts$/.test(sf.fileName)) return rows;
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
export function constantTableTargets(
  rows: ConstantTableRows,
  fileName: string,
  classes: readonly ClassInfo[],
  relativeImport: (from: string, to: string) => string,
): Map<string, string> {
  const targets = new Map<string, string>();
  for (const info of classes) {
    let owner: string | undefined;
    for (const [cpath, row] of rows) {
      if (row.fileName === fileName && row.exportName === info.name) owner = cpath;
    }
    if (owner === undefined) continue;
    for (const call of info.calls) {
      if (
        call.kind !== "hasMany" &&
        call.kind !== "hasAndBelongsToMany" &&
        call.kind !== "belongsTo" &&
        call.kind !== "hasOne"
      ) {
        continue;
      }
      if (call.options["polymorphic"] === "true" || call.options["through"]) continue;
      const explicit = call.options["className"];
      const typeName = explicit ? stripQuotes(explicit) : classify(call.name);
      const cpath = computeType(rows, owner, typeName);
      if (cpath === undefined) continue;
      const row = rows.get(cpath)!;
      targets.set(
        `${info.name}#${call.name}`,
        `import(${JSON.stringify(relativeImport(fileName, row.fileName))}).${row.exportName}`,
      );
    }
  }
  return targets;
}

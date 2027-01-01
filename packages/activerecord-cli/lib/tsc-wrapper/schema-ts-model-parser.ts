import * as ts from "typescript/ast";
import { tsApi } from "../type-virtualization/ts-api.js";
import { singularize } from "@blazetrails/activesupport";
import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";
import { ForeignKeyDefinition, type ReferentialAction } from "@blazetrails/activerecord";
import type { IntrospectedIndex, IntrospectedTable } from "../model-codegen.js";
import {
  type DumpColumnSchema,
  strLiteral,
  objPropValue,
  idTypeOf,
  parseCreateTable,
  synthesizePk,
  walkBody,
} from "./schema-ts-parser.js";

function isFalse(node: ts.Expression | undefined): boolean {
  return !!node && node.kind === ts.SyntaxKind.FalseKeyword;
}

/** @internal */
function defaultIdTypeOf(node: ts.Node): string | undefined {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "define"
  ) {
    const adapter = node.typeArguments?.[0];
    return adapter &&
      ts.isTypeReferenceNode(adapter) &&
      ts.isIdentifier(adapter.typeName) &&
      adapter.typeName.text === "SQLite3Adapter"
      ? "integer"
      : "bigint";
  }
  return node.forEachChild(defaultIdTypeOf);
}

const SERIAL_TYPES: Readonly<Record<string, string>> = { serial: "integer", bigserial: "bigint" };

/** @internal */
function primaryKeyFor(
  opts: ts.ObjectLiteralExpression | undefined,
  defaultIdType: string,
): {
  primaryKey: string | string[] | null;
  idColumn: { name: string; type: string; null: boolean } | null;
} {
  const pkVal = opts && objPropValue(opts, "primaryKey");
  if (pkVal && ts.isArrayLiteralExpression(pkVal)) {
    const names = pkVal.elements
      .map((el) => strLiteral(el))
      .filter((n): n is string => n !== undefined);
    return { primaryKey: names, idColumn: null };
  }
  const pk = synthesizePk(opts);
  if (!pk) return { primaryKey: null, idColumn: null };
  const idType = idTypeOf(opts) ?? defaultIdType;
  const type = Object.hasOwn(SERIAL_TYPES, idType) ? SERIAL_TYPES[idType] : idType;
  return { primaryKey: pk.name, idColumn: { name: pk.name, type, null: pk.col.null } };
}

/** @internal */
function buildColumns(
  idColumn: { name: string; type: string; null: boolean } | null,
  arrowBody: ts.Block | undefined,
): { name: string; type: string; null: boolean }[] {
  const columns: { name: string; type: string; null: boolean }[] = [];
  if (idColumn) columns.push(idColumn);
  if (arrowBody) {
    const table: Record<string, DumpColumnSchema> = Object.create(null);
    walkBody(arrowBody, table);
    for (const [name, col] of Object.entries(table)) {
      columns.push({ name, type: col.type, null: col.null });
    }
  }
  return columns;
}

/** @internal */
function parseDeferrable(opts: ts.ObjectLiteralExpression): "immediate" | "deferred" | undefined {
  const str = strLiteral(objPropValue(opts, "deferrable"));
  return str === "immediate" || str === "deferred" ? str : undefined;
}

/** @internal */
function parseAddForeignKey(call: ts.CallExpression): ForeignKeyDefinition | undefined {
  const args = call.arguments;
  const fromTable = strLiteral(args[0]);
  const toTable = strLiteral(args[1]);
  if (!fromTable || !toTable) return undefined;

  const opts = args.length >= 3 && ts.isObjectLiteralExpression(args[2]) ? args[2] : undefined;

  const columnList = (key: string): string | string[] | undefined => {
    const value = opts && objPropValue(opts, key);
    if (!value || !ts.isArrayLiteralExpression(value)) return strLiteral(value);
    return value.elements.map((el) => strLiteral(el)).filter((c) => c !== undefined);
  };
  const column = columnList("column") ?? `${singularize(toTable)}_id`;
  const primaryKey = columnList("primaryKey") ?? "id";
  const synthesizeName = (table: string, col: string): string => {
    const cols = col.split(",").map((c) => c.trim());
    const identifier = `${table}_${cols.join("_and_")}_fk`;
    const hex = getCrypto().createHash("sha256").update(identifier).digest("hex").slice(0, 10);
    return `fk_rails_${hex}`;
  };
  const name =
    (opts && strLiteral(objPropValue(opts, "name"))) ?? synthesizeName(fromTable, String(column));
  const onDelete = opts
    ? (strLiteral(objPropValue(opts, "onDelete")) as ReferentialAction | undefined)
    : undefined;
  const onUpdate = opts
    ? (strLiteral(objPropValue(opts, "onUpdate")) as ReferentialAction | undefined)
    : undefined;
  const deferrable = opts ? parseDeferrable(opts) : undefined;
  const validate = !(opts && isFalse(objPropValue(opts, "validate")));

  return new ForeignKeyDefinition(fromTable, toTable, {
    column,
    primaryKey,
    name,
    onDelete,
    onUpdate,
    deferrable,
    validate,
  });
}

/** @internal */
function parseIndex(method: string, args: readonly ts.Expression[]): IntrospectedIndex | undefined {
  const [columnNode, optsNode] = args;
  if (!columnNode) return undefined;
  const elements = ts.isArrayLiteralExpression(columnNode) ? columnNode.elements : [columnNode];
  const columns = elements.map((el) => strLiteral(el)).filter((c): c is string => c !== undefined);
  if (columns.length !== elements.length) return undefined;

  const opts = optsNode && ts.isObjectLiteralExpression(optsNode) ? optsNode : undefined;
  const unique =
    method.endsWith("niqueConstraint") ||
    (opts !== undefined && objPropValue(opts, "unique")?.kind === ts.SyntaxKind.TrueKeyword);
  const where = opts && objPropValue(opts, "where");
  return { columns, unique, ...(where ? { where: strLiteral(where) ?? "" } : {}) };
}

/** @internal */
function buildIndexes(arrowBody: ts.Block | undefined): IntrospectedIndex[] {
  const indexes: IntrospectedIndex[] = [];
  for (const stmt of arrowBody?.statements ?? []) {
    if (!ts.isExpressionStatement(stmt) || !ts.isCallExpression(stmt.expression)) continue;
    const { expression, arguments: args } = stmt.expression;
    if (!ts.isPropertyAccessExpression(expression)) continue;
    const method = expression.name.text;
    if (method !== "index" && method !== "uniqueConstraint") continue;
    const index = parseIndex(method, args);
    if (index) indexes.push(index);
  }
  return indexes;
}

/** @internal */
function visitIndexes(node: ts.Node, byTable: Map<string, IntrospectedIndex[]>): void {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ["addIndex", "addUniqueConstraint"].includes(node.expression.name.text)
  ) {
    const [tableNode, ...args] = node.arguments;
    const table = strLiteral(tableNode);
    const index = parseIndex(node.expression.name.text, args);
    if (table && index) byTable.set(table, [...(byTable.get(table) ?? []), index]);
  }
  node.forEachChild((child) => visitIndexes(child, byTable));
}

/** @internal */
function visitForeignKeys(node: ts.Node, byTable: Map<string, ForeignKeyDefinition[]>): void {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "addForeignKey"
  ) {
    const fk = parseAddForeignKey(node);
    if (fk) {
      const list = byTable.get(fk.fromTable);
      if (list) list.push(fk);
      else byTable.set(fk.fromTable, [fk]);
    }
  }
  node.forEachChild((child) => visitForeignKeys(child, byTable));
}

/** @internal */
function visitTables(
  node: ts.Node,
  tables: IntrospectedTable[],
  byTable: Map<string, ForeignKeyDefinition[]>,
  indexesByTable: Map<string, IntrospectedIndex[]>,
  defaultIdType: string,
): void {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "createTable"
  ) {
    const parsed = parseCreateTable(node);
    if (parsed) {
      const { name, opts, arrowBody } = parsed;
      const { primaryKey, idColumn } = primaryKeyFor(opts, defaultIdType);
      tables.push({
        name,
        primaryKey,
        foreignKeys: byTable.get(name) ?? [],
        columns: buildColumns(idColumn, arrowBody),
        indexes: [...buildIndexes(arrowBody), ...(indexesByTable.get(name) ?? [])],
      });
    }
  }
  node.forEachChild((child) => visitTables(child, tables, byTable, indexesByTable, defaultIdType));
}

export function parseSchemaForModels(source: string, filePath: string): IntrospectedTable[] {
  using retained = tsApi().createSourceFile(filePath, source);
  const { sourceFile } = retained;
  const byTable = new Map<string, ForeignKeyDefinition[]>();
  visitForeignKeys(sourceFile, byTable);
  const indexesByTable = new Map<string, IntrospectedIndex[]>();
  visitIndexes(sourceFile, indexesByTable);
  const tables: IntrospectedTable[] = [];
  const defaultIdType = defaultIdTypeOf(sourceFile) ?? "bigint";
  visitTables(sourceFile, tables, byTable, indexesByTable, defaultIdType);
  return tables;
}

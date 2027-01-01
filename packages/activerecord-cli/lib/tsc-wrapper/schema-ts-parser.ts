import * as ts from "../type-virtualization/ts-ast.js";

export interface DumpColumnSchema {
  type: string;
  null: boolean;
  arrayElementType?: string;
  primaryKey?: number;
}
export type SchemaColumnsByTable = Record<string, Record<string, DumpColumnSchema>>;

const DEFAULT_PK_TYPE = "bigint";

const SERIAL_TYPES: Readonly<Record<string, string>> = { serial: "integer", bigserial: "bigint" };

function columnTypeOf(schemaType: string): string {
  return Object.hasOwn(SERIAL_TYPES, schemaType) ? SERIAL_TYPES[schemaType] : schemaType;
}

export function strLiteral(node: ts.Node | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return undefined;
}

export function objPropValue(
  obj: ts.ObjectLiteralExpression,
  key: string,
): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = ts.isIdentifier(prop.name) ? prop.name.text : strLiteral(prop.name);
    if (name === key) return prop.initializer;
  }
  return undefined;
}

function isFalse(node: ts.Expression | undefined): boolean {
  return !!node && node.kind === ts.SyntaxKind.FalseKeyword;
}

function isArrayLiteral(node: ts.Expression | undefined): node is ts.ArrayLiteralExpression {
  return !!node && ts.isArrayLiteralExpression(node);
}

export function parseCreateTable(
  call: ts.CallExpression,
):
  | { name: string; opts: ts.ObjectLiteralExpression | undefined; arrowBody: ts.Block | undefined }
  | undefined {
  const args = call.arguments;
  const name = strLiteral(args[0]);
  if (!name) return undefined;

  let opts: ts.ObjectLiteralExpression | undefined;
  let arrowBody: ts.Block | undefined;

  if (args.length === 2) {
    const second = args[1];
    if (second && ts.isArrowFunction(second) && ts.isBlock(second.body)) {
      arrowBody = second.body;
    }
  } else if (args.length >= 3) {
    const second = args[1];
    if (second && ts.isObjectLiteralExpression(second)) opts = second;
    const third = args[2];
    if (third && ts.isArrowFunction(third) && ts.isBlock(third.body)) {
      arrowBody = third.body;
    }
  }

  return { name, opts, arrowBody };
}

function idTypeOf(opts: ts.ObjectLiteralExpression | undefined): string | undefined {
  const idVal = opts && objPropValue(opts, "id");
  return strLiteral(
    idVal && ts.isObjectLiteralExpression(idVal) ? objPropValue(idVal, "type") : idVal,
  );
}

/** @internal */
export function synthesizePk(
  opts: ts.ObjectLiteralExpression | undefined,
  defaultIdType: string = DEFAULT_PK_TYPE,
): { name: string; col: DumpColumnSchema } | null {
  if (!opts) return { name: "id", col: { type: defaultIdType, null: false, primaryKey: 0 } };

  const idVal = objPropValue(opts, "id");
  const pkVal = objPropValue(opts, "primaryKey");

  if (isArrayLiteral(pkVal) || isFalse(idVal)) return null;
  const id = idTypeOf(opts) ?? "primary_key";
  const idType = id === "primary_key" ? defaultIdType : id;
  return {
    name: strLiteral(pkVal) ?? "id",
    col: {
      type: columnTypeOf(idType),
      null: false,
      primaryKey: 0,
    },
  };
}

const NON_COLUMN_METHODS = new Set([
  "index",
  "foreignKey",
  "checkConstraint",
  "exclusionConstraint",
  "uniqueConstraint",
]);

function parseColumnStatement(stmt: ts.Statement): { colName: string; col: DumpColumnSchema }[] {
  if (!ts.isExpressionStatement(stmt)) return [];
  const call = stmt.expression;
  if (!ts.isCallExpression(call)) return [];

  const access = call.expression;
  if (!ts.isPropertyAccessExpression(access)) return [];
  const method = access.name.text;

  const args = call.arguments;

  if (NON_COLUMN_METHODS.has(method)) return [];

  if (method === "timestamps") {
    return [
      { colName: "created_at", col: { type: "datetime", null: false } },
      { colName: "updated_at", col: { type: "datetime", null: false } },
    ];
  }

  const colName = strLiteral(args[0]);
  if (!colName) return [];

  if (method === "column") {
    const sqlType = strLiteral(args[1]);
    if (!sqlType) return [];
    const optsNode =
      args.length >= 3 && ts.isObjectLiteralExpression(args[2]) ? args[2] : undefined;
    const nullFalse = !!(optsNode && isFalse(objPropValue(optsNode, "null")));
    const isArray = !!(
      optsNode && objPropValue(optsNode, "array")?.kind === ts.SyntaxKind.TrueKeyword
    );
    if (isArray) {
      return [{ colName, col: { type: "array", null: !nullFalse, arrayElementType: sqlType } }];
    }
    const col: DumpColumnSchema = { type: columnTypeOf(sqlType), null: !nullFalse };
    return [{ colName, col }];
  }

  const optsNode = args.length >= 2 && ts.isObjectLiteralExpression(args[1]) ? args[1] : undefined;
  const nullFalse = !!(optsNode && isFalse(objPropValue(optsNode, "null")));
  const isArray = !!(
    optsNode && objPropValue(optsNode, "array")?.kind === ts.SyntaxKind.TrueKeyword
  );

  if (isArray) {
    const col: DumpColumnSchema = {
      type: "array",
      null: !nullFalse,
      arrayElementType: method,
    };
    return [{ colName, col }];
  }

  const col: DumpColumnSchema = { type: columnTypeOf(method), null: !nullFalse };
  return [{ colName, col }];
}

export function walkBody(body: ts.Block, table: Record<string, DumpColumnSchema>): void {
  for (const stmt of body.statements) {
    for (const { colName, col } of parseColumnStatement(stmt)) {
      table[colName] = col;
    }
  }
}

function visitNode(node: ts.Node, result: SchemaColumnsByTable): void {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "createTable"
  ) {
    const parsed = parseCreateTable(node);
    if (parsed) {
      const { name, opts, arrowBody } = parsed;
      const table: Record<string, DumpColumnSchema> = Object.create(null);

      const pk = synthesizePk(opts);
      if (pk) table[pk.name] = pk.col;

      if (arrowBody) {
        walkBody(arrowBody, table);
      }

      const pkVal = opts && objPropValue(opts, "primaryKey");
      if (isArrayLiteral(pkVal)) {
        pkVal.elements.forEach((el, index) => {
          const col = table[strLiteral(el) ?? ""];
          if (col) col.primaryKey = index;
        });
      }

      result[name] = table;
    }
  }
  node.forEachChild((child) => visitNode(child, result));
}

export function parseSchemaTs(source: string, filePath: string): SchemaColumnsByTable {
  using retained = ts.tsParser().createSourceFile(filePath, source);
  const { sourceFile } = retained;
  const result: SchemaColumnsByTable = Object.create(null);
  visitNode(sourceFile, result);
  return result;
}

export interface SchemaStatement {
  call: string | null;
  args: unknown[];
  line?: number;
  body?: SchemaStatement[];
}

export interface SchemaDefinition {
  schemaVersion: string | null;
  info: unknown;
  statements: SchemaStatement[];
}

function literalValue(node: ts.Expression, sourceFile: ts.SourceFile): unknown {
  const string = strLiteral(node);
  if (string !== undefined) return string;
  if (ts.isNumericLiteral(node)) {
    const digits = node.getText(sourceFile).replaceAll("_", "");
    const number = Number(digits);
    return Number.isInteger(number) && !Number.isSafeInteger(number) ? { $code: digits } : number;
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const operand = literalValue(node.operand, sourceFile);
    if (typeof operand === "number") return -operand;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((el) => literalValue(el, sourceFile));
  }
  if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
    return { $lambda: literalValue(node.body, sourceFile) };
  }
  if (ts.isObjectLiteralExpression(node)) {
    return Object.fromEntries(
      node.properties.map((prop) => {
        if (!ts.isPropertyAssignment(prop)) return ["$code", prop.getText(sourceFile)];
        const name = strLiteral((prop.name as ts.ComputedPropertyName).expression ?? prop.name);
        return [name ?? prop.name.getText(sourceFile), literalValue(prop.initializer, sourceFile)];
      }),
    );
  }
  if (ts.isNewExpression(node)) {
    const args = (node.arguments ?? []).map((arg) => literalValue(arg, sourceFile));
    const name = node.expression.getText(sourceFile);
    if (name === "Range" && args.length > 1) {
      return { $range: [args[0], args[1], args[2] === true] };
    }
    if (name === "Uint8Array" && Array.isArray(args[0])) return { $bytes: args[0] };
  }
  const [code, bigint] = /^(-?\d+)n$/.exec(node.getText(sourceFile)) ?? [];
  if (bigint === undefined) return { $code: code ?? node.getText(sourceFile) };
  return Number.isSafeInteger(Number(bigint)) ? Number(bigint) : { $code: bigint };
}

function parseStatement(stmt: ts.Statement, sourceFile: ts.SourceFile): SchemaStatement {
  let call = ts.isExpressionStatement(stmt) ? stmt.expression : undefined;
  if (call?.kind === ts.SyntaxKind.AwaitExpression) call = (call as ts.AwaitExpression).expression;
  if (
    !call ||
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression) ||
    !ts.isIdentifier(call.expression.expression)
  ) {
    return { call: null, args: [stmt.getText(sourceFile)] };
  }
  const args = [...call.arguments];
  const block = args.at(-1);
  const body =
    block && ts.isArrowFunction(block) && ts.isBlock(block.body) ? block.body : undefined;
  if (body) args.pop();
  return {
    call: call.expression.name.text,
    args: args.map((arg) => literalValue(arg, sourceFile)),
    ...(body ? { body: body.statements.map((s) => parseStatement(s, sourceFile)) } : {}),
  };
}

export function parseSchemaDefinition(source: string, filePath: string): SchemaDefinition | null {
  using retained = ts.tsParser().createSourceFile(filePath, source);
  const { sourceFile } = retained;
  if (ts.hasParseError(sourceFile)) {
    throw new SyntaxError(`${filePath} is not valid TypeScript`);
  }
  const find = (node: ts.Node): SchemaDefinition | undefined => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "define"
    ) {
      const block = node.arguments.at(-1);
      if (block && ts.isArrowFunction(block) && ts.isBlock(block.body)) {
        const receiver = node.expression.expression;
        const version = ts.isCallExpression(receiver) ? receiver.arguments[0] : undefined;
        const [info] = node.arguments;
        return {
          schemaVersion: version ? String(literalValue(version, sourceFile)) : null,
          info: info && info !== block ? literalValue(info, sourceFile) : {},
          statements: block.body.statements.map((s) => parseStatement(s, sourceFile)),
        };
      }
    }
    return node.forEachChild(find);
  };
  return find(sourceFile) ?? null;
}

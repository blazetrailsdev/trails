import * as Arel from "@blazetrails/arel";
import { Nodes, arelNode, type ArelNode } from "@blazetrails/arel";
import { actsLike, isBlank } from "@blazetrails/activesupport";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbInspect, rbObjAsString, rbObjRespondTo, toS } from "@blazetrails/ruby-compat/object";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import type { Quoting } from "./connection-adapters/abstract/quoting.js";
import type { AbstractAdapter } from "./connection-adapters/abstract-adapter.js";
import { PreparedStatementInvalid, UnknownAttributeReference } from "./errors.js";
import { Relation } from "./relation.js";
import { ActiveRecord } from "./namespaces.js";
import * as Sanitization from "./sanitization.js";

/** @internal */
export type Quoter = Pick<
  Quoting,
  "quote" | "quoteColumnName" | "quoteTableNameForAssignment" | "quoteString" | "castBoundValue"
>;

export function disallowRawSqlBang(
  this: { adapterClass(): typeof AbstractAdapter },
  args: unknown[],
  { permit = this.adapterClass().columnNameMatcher() }: { permit?: RegExp } = {},
): void {
  let unexpected: unknown[] | null = null;
  for (const arg of args) {
    if (isSymbol(arg) || arelNode(arg) || permit.test(rbObjAsString(arg).trim())) continue;
    (unexpected ||= []).push(arg);
  }

  if (unexpected) {
    throw new UnknownAttributeReference(
      "Dangerous query method (method whose arguments are used as raw " +
        "SQL) called with non-attribute argument(s): " +
        `${unexpected.map((arg) => rbInspect(arg)).join(", ")}.` +
        "This method should not be called with user-provided values, such as request " +
        "parameters or model attributes. Known-safe values can be passed " +
        "by wrapping them in Arel.sql().",
    );
  }
}

export function sanitizeSqlLike(string: string, escapeCharacter: string = "\\"): string {
  if (string.includes(escapeCharacter) && escapeCharacter !== "%" && escapeCharacter !== "_") {
    string = string.replaceAll(escapeCharacter, () => escapeCharacter + escapeCharacter);
  }

  return string.replace(/(?=[%_])/g, () => escapeCharacter);
}

/** @internal */
interface QuoterHost {
  connectionPool(): { withConnectionSync<T>(block: (connection: Quoter) => T): T };
}

export function sanitizeSqlArray(this: QuoterHost, ary: [string, ...unknown[]]): string {
  const [statement, ...values] = ary;
  if (values[0] instanceof Map)
    values[0] = Object.fromEntries([...values[0]].map(([k, v]) => [toS(k), v]));
  if (isPlainHash(values[0]) && statement.match(/:\w+/) != null) {
    return this.connectionPool().withConnectionSync((c) =>
      replaceNamedBindVariables(c, statement, values[0] as Record<string, unknown>),
    );
  } else if (statement.includes("?")) {
    return this.connectionPool().withConnectionSync((c) =>
      replaceBindVariables(c, statement, values),
    );
  } else if (isBlank(statement)) {
    return statement;
  } else {
    return this.connectionPool().withConnectionSync((c) =>
      format(statement, ...values.map((value) => c.quoteString(rbObjAsString(value)))),
    );
  }
}

export function sanitizeSqlForConditions(
  this: { sanitizeSqlArray(ary: [string, ...unknown[]]): string },
  condition: string | [string, ...unknown[]] | null | undefined,
): string | null {
  if (isBlank(condition)) return null;

  if (Array.isArray(condition)) {
    return this.sanitizeSqlArray(condition);
  } else {
    return condition as string;
  }
}

export const sanitizeSql = sanitizeSqlForConditions;

export function sanitizeSqlForAssignment(
  this: QuoterHost & {
    tableName?: string | null;
    sanitizeSqlArray(ary: [string, ...unknown[]]): string;
    sanitizeSqlHashForAssignment(attrs: Record<string, unknown>, table: string): string;
  },
  assignments: string | [string, ...unknown[]] | Record<string, unknown>,
  defaultTableName: string = this.tableName ?? "",
): string {
  if (Array.isArray(assignments)) {
    return this.sanitizeSqlArray(assignments);
  } else if (isPlainHash(assignments)) {
    return this.sanitizeSqlHashForAssignment(assignments, defaultTableName);
  } else {
    return assignments;
  }
}

export function sanitizeSqlForOrder(
  this: QuoterHost & {
    adapterClass(): typeof AbstractAdapter;
    disallowRawSqlBang(args: unknown[], options?: { permit?: RegExp }): void;
    sanitizeSqlArray(ary: [string, ...unknown[]]): string;
  },
  condition: string | ArelNode | [string | ArelNode, ...unknown[]],
): string | ArelNode | [string | ArelNode, ...unknown[]] {
  if (Array.isArray(condition) && rbObjAsString(condition[0] ?? null).includes("?")) {
    this.disallowRawSqlBang([condition[0] ?? null], {
      permit: this.adapterClass().columnNameWithOrderMatcher(),
    });

    if ((condition[0] ?? null) instanceof Nodes.SqlLiteral) {
      condition = [String(condition[0] ?? null), ...condition.slice(1)];
    }

    return Arel.sql(this.sanitizeSqlArray(condition as [string, ...unknown[]]));
  } else {
    return condition;
  }
}

export function sanitizeSqlHashForAssignment(
  this: QuoterHost & {
    typeForAttribute(name: string): { cast(v: unknown): unknown; serialize(v: unknown): unknown };
  },
  attrs: Record<string, unknown>,
  table: string,
): string {
  return this.connectionPool().withConnectionSync((c) =>
    Object.entries(attrs)
      .map(([attr, value]) => {
        const type = this.typeForAttribute(attr);
        value = type.serialize(type.cast(value));
        return `${c.quoteTableNameForAssignment(table, attr)} = ${c.quote(value)}`;
      })
      .join(", "),
  );
}

export const ClassMethods = {
  sanitizeSql,
  sanitizeSqlArray,
  sanitizeSqlLike,
  sanitizeSqlForConditions,
  sanitizeSqlForAssignment,
  sanitizeSqlForOrder,
  sanitizeSqlHashForAssignment,
  disallowRawSqlBang,
};

/** @internal */
export function replaceBindVariables(
  connection: Quoter,
  statement: string,
  values: unknown[],
): string {
  raiseIfBindArityMismatch(statement, statement.match(/\?/g)?.length ?? 0, values.length);
  const bound = [...values];
  let result = statement;
  result = result.replace(/\?/g, () => replaceBindVariable(connection, bound.shift()));
  return result;
}

/** @internal */
function replaceBindVariable(connection: Quoter, value: unknown): string {
  if (value instanceof Relation) {
    return value.toSql();
  } else {
    return quoteBoundValue(connection, value);
  }
}

/** @internal */
export function replaceNamedBindVariables(
  connection: Quoter,
  statement: string,
  bindVars: Record<string, unknown>,
): string {
  let result = statement;
  result = result.replace(
    /([:\\]?):([a-zA-Z]\w*)/g,
    (match: string, prefix: string, name: string) => {
      if (prefix === ":") {
        return match;
      } else if (prefix === "\\") {
        return match.slice(1);
      } else {
        if (!Object.hasOwn(bindVars, name)) {
          throw new PreparedStatementInvalid(`missing value for :${name} in ${statement}`);
        }
        return replaceBindVariable(connection, bindVars[name]);
      }
    },
  );
  return result;
}

/** @internal */
function quoteBoundValue(connection: Quoter, value: unknown): string {
  if (rbObjRespondTo(value, "map") && !actsLike.call(value, "string")) {
    const values = (value as { map<R>(b: (v: unknown) => R): R[] }).map((v) =>
      rbObjRespondTo(v, "idForDatabase") ? (v as { idForDatabase: unknown }).idForDatabase : v,
    );
    if (values.length === 0) {
      return connection.quote(connection.castBoundValue(null));
    } else {
      return values.map((v) => connection.quote(connection.castBoundValue(v))).join(",");
    }
  } else {
    if (rbObjRespondTo(value, "idForDatabase")) {
      value = (value as { idForDatabase: unknown }).idForDatabase;
    }
    return connection.quote(connection.castBoundValue(value));
  }
}

function isPlainHash(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** @internal */
function raiseIfBindArityMismatch(statement: string, expected: number, provided: number): void {
  if (expected !== provided) {
    throw new PreparedStatementInvalid(
      `wrong number of bind variables (${provided} for ${expected}) in: ${statement}`,
    );
  }
}

ActiveRecord.Sanitization = Sanitization;

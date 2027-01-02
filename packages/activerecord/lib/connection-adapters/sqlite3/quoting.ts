import "../../constants.sqlite3-quoting.generated.js";
/**
 * SQLite3 quoting — SQLite-specific value and identifier quoting.
 *
 * Mirrors: ActiveRecord::ConnectionAdapters::SQLite3::Quoting
 *
 * @boundary-file: SQL value quoting branches on `instanceof Date` alongside
 *   Temporal types; legacy Date values from custom-typed columns hit a
 *   typed-error path that mirrors the abstract dispatcher.
 */

import {
  quote as abstractQuote,
  quoteDefaultExpression as abstractQuoteDefaultExpression,
  type QuotingHost,
  typeCast as abstractTypeCast,
  type QuotedTimeValue,
  type QuotingDispatchHost,
} from "../abstract/quoting.js";
import { BigDecimal } from "@blazetrails/activesupport";
import { Database } from "@blazetrails/sqlite3";
import { BinaryData } from "@blazetrails/activemodel";
import { isFinite, toF } from "@blazetrails/ruby-compat/numeric";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { toS } from "@blazetrails/ruby-compat/object";
import { ConnectionAdapters } from "../../namespaces.js";
import * as Quoting from "./quoting.js";

export function quote(this: QuotingDispatchHost, value: unknown): string {
  if (typeof value === "number" || value instanceof BigDecimal) {
    if (isFinite(value)) {
      return abstractQuote.call(this, value);
    } else {
      return `'${toS(value)}'`;
    }
  } else {
    return abstractQuote.call(this, value);
  }
}

export function quoteString(s: string): string {
  return Database.quote(s);
}

export function quoteTableNameForAssignment(_table: string, attr: string): string {
  return quoteColumnName(attr);
}

export function quotedTime(this: QuotingDispatchHost, value: QuotedTimeValue): string {
  value = value.change({ year: 2000, month: 1, day: 1 });
  return this.quotedDate(value).replace(/^\d{4}-\d{2}-\d{2} /, "2000-01-01 ");
}

const QUOTED_COLUMN_NAMES: Record<string, string> = Object.create(null);
const QUOTED_TABLE_NAMES: Record<string, string> = Object.create(null);

export function quotedBinary(value: BinaryData): string {
  return `x'${value.hex()}'`;
}

export function unquotedTrue(): number {
  return 1;
}

export function unquotedFalse(): number {
  return 0;
}

export function quoteDefaultExpression(
  this: QuotingDispatchHost & QuotingHost,
  value: unknown,
  column: Parameters<typeof abstractQuoteDefaultExpression>[1],
): string {
  if (typeof value === "function") {
    const called = (value as () => unknown)() as string;
    return /^\w+\(.*\)$/.test(called) ? `(${called})` : called;
  }
  return abstractQuoteDefaultExpression.call(this, value, column);
}

export function typeCast(this: QuotingDispatchHost, value: unknown): unknown {
  if (value instanceof BigDecimal || value instanceof Rational) {
    return toF(value);
  } else {
    return abstractTypeCast.call(this, value);
  }
}

export function columnNameMatcher(): RegExp {
  return COLUMN_NAME_MATCHER;
}

export function columnNameWithOrderMatcher(): RegExp {
  return COLUMN_NAME_WITH_ORDER_MATCHER;
}

export function quoteColumnName(name: unknown): string {
  return (QUOTED_COLUMN_NAMES[name as string] ||= `"${toS(name).replace(/"/g, '""')}"`);
}

export function quoteTableName(name: unknown): string {
  return (QUOTED_TABLE_NAMES[name as string] ||=
    `"${toS(name).replace(/"/g, '""').replace(/\./g, '"."')}"`);
}

const NAME = String.raw`(?:\w+|"\w+")`;
const COLUMN = String.raw`(?:\w+\.|"\w+"\.)?${NAME}`;
const S = String.raw`[ \t\r\n\f\v]`;
const NESTED_CALLS = new RegExp(String.raw`\b((?:\w+\()+)(?:${COLUMN})?(\)+)`, "g");

class ColumnListMatcher extends RegExp {
  constructor(suffix: string) {
    const item = String.raw`(?:${COLUMN}|\w+\(\))${suffix}`;
    super(`^${item}(?:${S}*,${S}*${item})*$`, "i");
  }

  override exec(string: string): RegExpExecArray | null {
    return super.exec(
      string.replace(NESTED_CALLS, (call, open: string, close: string) =>
        open.split("(").length - 1 === close.length ? "f()" : call,
      ),
    );
  }
}

const COLUMN_NAME_MATCHER = new ColumnListMatcher(`(?:(?:${S}+AS)?${S}+${NAME})?`);
const COLUMN_NAME_WITH_ORDER_MATCHER = new ColumnListMatcher(
  `(?:${S}+COLLATE${S}+${NAME})?(?:${S}+ASC|${S}+DESC)?`,
);

ConnectionAdapters.SQLite3.Quoting = Quoting;

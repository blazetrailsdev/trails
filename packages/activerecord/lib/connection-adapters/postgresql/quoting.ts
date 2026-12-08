import "../../constants.postgresql-quoting.generated.js";
import { BinaryData, type ValueType } from "@blazetrails/activemodel";
import { ActiveSupport, BigDecimal } from "@blazetrails/activesupport";
import {
  quote as abstractQuote,
  lookupCastType as abstractLookupCastType,
  quoteDefaultExpression as abstractQuoteDefaultExpression,
  quotedDate as abstractQuotedDate,
  type TemporalDateLike,
  typeCast as abstractTypeCast,
  type QuotingDispatchHost,
} from "../abstract/quoting.js";
import { Data as ArrayData } from "./oid/array.js";
import { Data as BitData } from "./oid/bit.js";
import { Data as XmlData } from "./oid/xml.js";
import { Utils } from "./utils.js";
import { PG, type Connection as PGConnection } from "@blazetrails/pg";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbFSend, toS, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { raiseIntWiderThan64bit } from "../../active-record.js";

export class IntegerOutOf64BitRange extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting::IntegerOutOf64BitRange";
  }
}

export interface BinaryBind {
  value: string;
  format: 1;
}

export interface DefaultExpressionColumn {
  sqlType?: string | null;
  type?: string | null;
  array?: boolean;
  oid?: number | null;
  fmod?: number | null;
}

export interface CastTypeLookupHost {
  lookupCastTypeFromColumn(column: DefaultExpressionColumn): { serialize(value: unknown): unknown };
  lookupCastType(sqlType: string | null): ValueType;
}

const QUOTED_COLUMN_NAMES: Record<string, string> = Object.create(null);
const QUOTED_TABLE_NAMES: Record<string, string> = Object.create(null);

/** @inventedArm if — PERMANENT */
export function escapeBytea(
  this: { _rawConnection: PGConnection | null },
  value: Uint8Array | string | null | undefined,
): string | undefined {
  if (value != null) {
    if (this._rawConnection == null) {
      const bytes = typeof value === "string" ? Buffer.from(value, "binary") : Buffer.from(value);
      return `\\x${bytes.toString("hex")}`;
    }
    return this._rawConnection.escapeBytea(value);
  }
}

export async function unescapeBytea(
  this: { validRawConnection(): unknown },
  value: string | null | undefined,
): Promise<Uint8Array | undefined> {
  if (value != null) {
    return ((await this.validRawConnection()) as PGConnection).unescapeBytea(value);
  }
}

export function checkIntInRange(value: bigint | number): void {
  if (value > 9223372036854775807n || value < -9223372036854775808n) {
    const exception = `Provided value outside of the range of a signed 64bit integer.

PostgreSQL will treat the column type in question as a numeric.
This may result in a slow sequential scan due to a comparison
being performed between an integer or bigint value and a numeric value.

To allow for this potentially unwanted behavior, set
ActiveRecord.raiseIntWiderThan64bit to false.
`;
    throw new IntegerOutOf64BitRange(exception);
  }
}

export function quote(this: QuotingDispatchHost, value: unknown): string | null {
  if (
    raiseIntWiderThan64bit() &&
    (typeof value === "bigint" || (typeof value === "number" && Number.isInteger(value)))
  ) {
    checkIntInRange(value);
  }

  if (value instanceof XmlData) {
    return `xml '${this.quoteString(value.toString())}'`;
  }
  if (value instanceof BitData) {
    if (value.isBinary()) return `B'${value.toString()}'`;
    else if (value.isHex()) return `X'${value.toString()}'`;
    return null;
  }
  if (typeof value === "number" || typeof value === "bigint" || value instanceof BigDecimal) {
    if (rbFSend(value, "isFinite")) {
      return abstractQuote.call(this, value);
    } else {
      return `'${toS(value)}'`;
    }
  }
  if (value instanceof ArrayData) {
    return quote.call(this, encodeArray.call(this, value));
  }
  if (value instanceof Range) {
    return quote.call(this, encodeRange.call(this, value));
  }
  return abstractQuote.call(this, value);
}

/**
 * @missingRailsCall with_raw_connection — PERMANENT
 * @inventedArm if — PERMANENT
 */
export function quoteString(this: { _rawConnection: PGConnection | null }, s: string): string {
  if (this._rawConnection == null) return s.replace(/'/g, "''");
  return this._rawConnection.escape(s);
}

export function quoteTableNameForAssignment(_table: string, attr: string): string {
  return quoteColumnName(attr);
}

export function quoteSchemaName(schemaName: string): string {
  return quoteColumnName(schemaName);
}

export function quotedDate(this: { defaultTimezone: string }, value: TemporalDateLike): string {
  if (year(value) <= 0) {
    const bceYear = format("%04d", -year(value) + 1);
    return abstractQuotedDate.call(this, value).replace(/^-?\d+/, bceYear) + " BC";
  } else {
    return abstractQuotedDate.call(this, value);
  }
}

export function quotedBinary(
  this: { _rawConnection: PGConnection | null },
  value: BinaryData,
): string {
  return `'${escapeBytea.call(this, value.toString())}'`;
}

export function quoteDefaultExpression(
  this: QuotingDispatchHost & CastTypeLookupHost,
  value: unknown,
  column: DefaultExpressionColumn,
): string | null {
  if (typeof value === "function") {
    return (value as () => unknown)() as string;
  } else if (column?.type === "uuid" && typeof value === "string" && value.includes("()")) {
    return value;
  } else if (column != null && "array" in column) {
    const type = this.lookupCastTypeFromColumn(column);
    return quote.call(this, type.serialize(value));
  } else {
    return abstractQuoteDefaultExpression.call(this, value, column);
  }
}

export function typeCast(this: QuotingDispatchHost, value: unknown): unknown {
  if (value instanceof BinaryData) {
    return { value: value.toString(), format: 1 };
  }
  if (value instanceof XmlData || value instanceof BitData) {
    return value.toString();
  }
  if (value instanceof ArrayData) {
    return encodeArray.call(this, value);
  }
  if (value instanceof Range) {
    return encodeRange.call(this, value);
  }
  if (value instanceof Rational) {
    return value.toF();
  }
  return abstractTypeCast.call(this, value);
}

/**
 * @internal
 * @missingRailsCall query_value — PERMANENT
 * @missingRailsCall quote — PERMANENT
 * @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips
 */
export function lookupCastType(this: RegtypeOidHost, sqlType: string | null): ValueType {
  return abstractLookupCastType.call(this as never, regtypeOid.call(this, sqlType));
}

/** @internal */
function encodeArray(this: QuotingDispatchHost, arrayData: ArrayData): string {
  const values = typeCastArray.call(this, arrayData.values);
  const result = arrayData.encoder.encode(values);
  determineEncodingOfStringsInArray(values);
  return result;
}

export interface LookupableTypeMap {
  lookup(oid: number, fmod: number, sqlType: string): ValueType;
}

export interface RegtypeOidHost {
  typeMap: LookupableTypeMap;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _regtypeOids?: Map<string, number>;
}

export interface CastableColumn {
  oid?: number | null;
  fmod?: number | null;
  sqlType?: string | null;
}

/** @internal */
export function encodeRange(this: QuotingDispatchHost, range: Range<unknown>): string {
  const begin = typeCastRangeValue.call(this, range.begin) ?? "";
  const end = typeCastRangeValue.call(this, range.end) ?? "";
  return `[${begin},${end}${range.excludeEnd ? ")" : "]"}`;
}

/** @internal */
function determineEncodingOfStringsInArray(_value: unknown): null {
  return null;
}

/** @internal */
function typeCastArray(this: QuotingDispatchHost, values: unknown[]): unknown[] {
  return values.map((item) =>
    Array.isArray(item) ? typeCastArray.call(this, item) : typeCast.call(this, item),
  );
}

/** @internal */
function typeCastRangeValue(this: QuotingDispatchHost, value: unknown): unknown {
  return isInfinity(value) ? "" : typeCast.call(this, value);
}

/** @internal */
function isInfinity(value: unknown): 1 | -1 | null | false {
  return rbObjRespondTo(value, "isInfinite") && (rbFSend(value, "isInfinite") as 1 | -1 | null);
}

export function columnNameMatcher(): RegExp {
  const col0 = String.raw`(?:(?:\w+|"\w+")\.){0,2}(?:\w+|"\w+")(?:::\w+)?`;
  const col1 = String.raw`(?:${col0}|\w+\((?:|${col0})\)(?:::\w+)?)`;
  const atom = String.raw`(?:${col0}|\w+\((?:|${col1})\)(?:::\w+)?)`;
  const id = String.raw`(?:\w+|"\w+")`;
  return new RegExp(
    `^(${atom}(?:(?:\\s+AS)?\\s+${id})?)(?:\\s*,\\s*${atom}(?:(?:\\s+AS)?\\s+${id})?)*$`,
    "i",
  );
}

export function columnNameWithOrderMatcher(): RegExp {
  const col0 = String.raw`(?:(?:\w+|"\w+")\.){0,2}(?:\w+|"\w+")(?:::\w+)?`;
  const col1 = String.raw`(?:${col0}|\w+\((?:|${col0})\)(?:::\w+)?)`;
  const atom = String.raw`(?:${col0}|\w+\((?:|${col1})\)(?:::\w+)?)`;
  return new RegExp(
    `^(${atom}(?:\\s+COLLATE\\s+"\\w+")?(?:\\s+ASC|\\s+DESC)?(?:\\s+NULLS\\s+(?:FIRST|LAST))?)(?:\\s*,\\s*${atom}(?:\\s+COLLATE\\s+"\\w+")?(?:\\s+ASC|\\s+DESC)?(?:\\s+NULLS\\s+(?:FIRST|LAST))?)*$`,
    "i",
  );
}

export function quoteColumnName(name: unknown): string {
  return (QUOTED_COLUMN_NAMES[name as string] ||= PG.Connection.quoteIdent(toS(name)));
}

export function quoteTableName(name: unknown): string {
  return (QUOTED_TABLE_NAMES[name as string] ||= Utils.extractSchemaQualifiedName(
    toS(name),
  ).quoted());
}

/** @inventedArm try — PERMANENT */
export function lookupCastTypeFromColumn(
  this: { typeMap: LookupableTypeMap; verifyBang(): Promise<void> },
  column: CastableColumn,
): ValueType {
  if (this.typeMap == null) {
    this.verifyBang().catch((reason: Error) => {
      ActiveSupport.errorReporter.report(reason, { handled: true });
    });
  }
  return this.typeMap.lookup(column.oid as number, column.fmod as number, column.sqlType as string);
}

function regtypeOid(this: RegtypeOidHost, sqlType: string | null): string | number | null {
  if (typeof sqlType !== "string") return sqlType;
  const name = sqlType
    .replace(/\([^)]*\)/, "")
    .replace(/\s+/g, " ")
    .trim();
  const bare = name.slice(name.lastIndexOf(".") + 1);
  return this._regtypeOids?.get(name) ?? this._regtypeOids?.get(bare) ?? bare;
}

function year(value: TemporalDateLike): number {
  if ("year" in value) return Number(value.year);
  // boundary: a JS `Date` a caller still holds is a local Ruby `Time`.
  if (value instanceof Date) return value.getFullYear();
  return value.toZonedDateTimeISO("UTC").year;
}

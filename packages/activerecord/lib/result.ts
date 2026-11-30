import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { last } from "@blazetrails/ruby-compat/array";
import {
  block,
  eachKey,
  fetch,
  hasKey,
  keys as hashKeys,
  Hash,
  hashAref,
  size,
  transformValues,
} from "@blazetrails/ruby-compat/hash";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ActiveRecord } from "./namespaces.js";
import { FutureResult, type Complete } from "./future-result.js";
import { defaultValue } from "./type.js";

export type ColumnType = { deserialize(value: unknown): unknown };
export type ColumnTypes = Record<string | number, ColumnType>;

const EMPTY_COLUMN_TYPES: ColumnTypes = Object.freeze({});

export class IndexedRow {
  private readonly columnIndexes: Record<string, number> | Hash<string, number>;
  private readonly row: unknown[];

  constructor(columnIndexes: Record<string, number> | Hash<string, number>, row: unknown[]) {
    this.columnIndexes = columnIndexes;
    this.row = row;
  }

  get size(): number {
    return size(this.columnIndexes);
  }

  get length(): number {
    return this.size;
  }

  keys(): string[] {
    return hashKeys(this.columnIndexes);
  }

  eachKey(block: (key: string) => void): void {
    eachKey(this.columnIndexes, block);
  }

  isKey(column: string): boolean {
    return hasKey(this.columnIndexes, column);
  }

  fetch(column: string, block?: () => unknown): unknown {
    let index;
    if ((index = hashAref(this.columnIndexes, column) as number | null) != null) {
      return this.row[index];
    } else if (block) {
      return block();
    } else {
      throw new KeyError(`key not found: ${rbInspect(column)}`);
    }
  }

  get(column: string): unknown {
    let index;
    if ((index = hashAref(this.columnIndexes, column) as number | null) != null) {
      return this.row[index];
    }
    return null;
  }

  toH(): Record<string, unknown> {
    return transformValues(this.columnIndexes, (index) => this.row[index]) as Record<
      string,
      unknown
    >;
  }

  toHash(): Record<string, unknown> {
    return this.toH();
  }

  equals(other: unknown): boolean {
    if (isPlainObject(other) || other instanceof Hash) {
      return rbEqual(this.toHash(), other);
    } else {
      return this === other;
    }
  }
}

export class Result {
  declare static IndexedRow: typeof IndexedRow;
  readonly columns: string[];
  rows: unknown[][];
  columnTypes: ColumnTypes;

  /** @internal */
  _hashRows: Record<string, unknown>[] | null = null;
  /** @internal */
  protected _columnIndexes: Record<string, number> | null = null;
  /** @internal */
  protected _indexedRows: readonly IndexedRow[] | null = null;

  constructor(columns: string[], rows: unknown[][], columnTypes: ColumnTypes | null = null) {
    this.columns = columns;
    this.rows = rows;
    this.columnTypes = columnTypes ?? EMPTY_COLUMN_TYPES;
  }

  static empty({ async = false }: { async?: boolean } = {}): Result {
    if (async) {
      return emptyAsync() as unknown as Result;
    } else {
      return EMPTY;
    }
  }

  /** @noRailsEquivalent CONVERGEABLE result-includes-enumerable-and-cast-values-asks-columns-one-p */
  [Symbol.iterator](): IterableIterator<Record<string, unknown>> {
    return this.hashRows()[Symbol.iterator]();
  }

  includesColumn(name: string | null): boolean {
    return this.columns.includes(name as string);
  }

  get length(): number {
    return this.rows.length;
  }

  isEmpty(): boolean {
    return this.rows.length === 0;
  }

  each(block: (row: Record<string, unknown>) => void): void;
  each(): IterableIterator<Record<string, unknown>> & { size: number };
  each(
    block?: (row: Record<string, unknown>) => void,
  ): (IterableIterator<Record<string, unknown>> & { size: number }) | void {
    const rows = this.hashRows();
    if (block) {
      for (const row of rows) block(row);
      return;
    }
    const iter = rows[Symbol.iterator]() as unknown as IterableIterator<Record<string, unknown>> & {
      size: number;
    };
    Object.defineProperty(iter, "size", { value: this.rows.length });
    return iter;
  }

  toAry(): Record<string, unknown>[] {
    return this.hashRows();
  }

  toArray(): Record<string, unknown>[] {
    return this.toAry();
  }

  pluck(key: string): unknown[];
  pluck(...keys: string[]): unknown[][];
  pluck(...keys: string[]): unknown[] {
    const indexes = this.columnIndexes;
    if (keys.length === 1) {
      const i = indexes[keys[0]];
      return i === undefined ? this.rows.map(() => undefined) : this.rows.map((row) => row[i]);
    }
    const idxs = keys.map((k) => indexes[k]);
    return this.rows.map((row) => idxs.map((i) => (i === undefined ? undefined : row[i])));
  }

  at(idx: number): Record<string, unknown> | undefined {
    const rows = this.hashRows();
    return idx < 0 ? rows[rows.length + idx] : rows[idx];
  }

  first(): Record<string, unknown> | undefined;
  first(n: number): Record<string, unknown>[];
  first(n?: number): Record<string, unknown> | Record<string, unknown>[] | undefined {
    const rows = this.hashRows();
    if (n === undefined) return rows[0];
    if (n < 0) throw new ArgumentError("attempt to take negative size");
    return rows.slice(0, n);
  }

  last(): Record<string, unknown> | null;
  last(n: number): Record<string, unknown>[];
  last(n?: number): Record<string, unknown> | Record<string, unknown>[] | null {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- n may be 0, where slice(-0) answers every row
    return n != null ? last(this.hashRows(), n) : (this.hashRows().at(-1) ?? null);
  }

  result(): Result {
    return this;
  }

  cancel(): Result {
    return this;
  }

  /** @missingRailsCall one? — CONVERGEABLE result-includes-enumerable-and-cast-values-asks-columns-one-p */
  castValues(typeOverrides: ColumnTypes | Hash<string, ColumnType> | ColumnType[] = {}): unknown[] {
    if (this.columns.length === 1) {
      const type = Array.isArray(typeOverrides)
        ? typeOverrides[0]
        : this.columnType(this.columns[0], 0, typeOverrides);

      return this.rows.map(([value]) => type.deserialize(value));
    } else {
      const types = Array.isArray(typeOverrides)
        ? typeOverrides
        : this.columns.map((name, i) => this.columnType(name, i, typeOverrides));

      return this.rows.map((values) =>
        Array.from({ length: values.length }, (_, i) => types[i].deserialize(values[i])),
      );
    }
  }

  initializeCopy(other: Result): void {
    this.rows = this.rows.slice();
    this.columnTypes = { ...this.columnTypes };
    this._hashRows = null;
  }

  freeze(): this {
    Object.freeze(this.hashRows());
    Object.freeze(this.indexedRows);
    Object.freeze(this);
    return this;
  }

  get columnIndexes(): Record<string, number> {
    return (this._columnIndexes ??= (() => {
      let index = 0;
      const hash: Record<string, number> = {};
      const length = this.columns.length;
      while (index < length) {
        hash[this.columns[index]] = index;
        index += 1;
      }
      return Object.freeze(hash);
    })());
  }

  get indexedRows(): readonly IndexedRow[] {
    return (this._indexedRows ??= (() => {
      const columns = this.columnIndexes;
      return Object.freeze(this.rows.map((row) => new IndexedRow(columns, row)));
    })());
  }

  /** @internal */
  private hashRows(): Record<string, unknown>[] {
    return (this._hashRows ??= this.rows.map((row) =>
      Object.fromEntries(
        Object.entries(this.columnIndexes).map(([key, index]) => [key, row[index]]),
      ),
    ));
  }

  /** @internal */
  private columnType(
    name: string,
    index: number,
    typeOverrides: ColumnTypes | Hash<string, ColumnType>,
  ): ColumnType {
    return columnType(this, name, index, typeOverrides);
  }
}

const EMPTY_COLUMNS = Object.freeze([]) as unknown as string[];
const EMPTY_ROWS = Object.freeze([]) as unknown as unknown[][];
const EMPTY = new Result(EMPTY_COLUMNS, EMPTY_ROWS, EMPTY_COLUMN_TYPES).freeze();

let EMPTY_ASYNC: Complete | undefined;

function emptyAsync(): Complete {
  return (EMPTY_ASYNC ??= FutureResult.wrap(EMPTY) as Complete);
}

/** @internal */
export function columnType(
  result: Result,
  name: string,
  index: number,
  typeOverrides: ColumnTypes | Hash<string, ColumnType>,
): ColumnType {
  const columnTypes = result.columnTypes;
  return fetch<ColumnType>(
    typeOverrides,
    name,
    block(() =>
      fetch<ColumnType>(
        columnTypes,
        index as unknown as string,
        block(() => fetch<ColumnType>(columnTypes, name, defaultValue())),
      ),
    ),
  );
}

ActiveRecord.Result = Result;
Result.IndexedRow = IndexedRow;

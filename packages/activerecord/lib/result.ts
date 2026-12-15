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
import { FutureResult } from "./future-result.js";
import { defaultValue } from "./type.js";

export type ColumnType = { deserialize(value: unknown): unknown };
export type ColumnTypes = Record<string | number, ColumnType>;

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
  readonly affectedRows: number | null;

  /** @internal */
  protected _columnTypes: readonly (ColumnType | null | undefined)[] | null;
  /** @internal */
  protected _typesHash: ColumnTypes | null = null;

  /** @internal */
  _hashRows: Record<string, unknown>[] | null = null;
  /** @internal */
  protected _columnIndexes: Record<string, number> | null = null;
  /** @internal */
  protected _indexedRows: readonly IndexedRow[] | null = null;

  constructor(
    columns: string[],
    rows: unknown[][],
    columnTypes: readonly (ColumnType | null | undefined)[] | null = null,
    { affectedRows = null }: { affectedRows?: number | null } = {},
  ) {
    this.columns = Object.freeze(columns) as string[];
    this.rows = rows;
    this._hashRows = null;
    this._columnTypes = columnTypes != null ? Object.freeze(columnTypes) : null;
    this._typesHash = null;
    this._columnIndexes = null;
    this.affectedRows = affectedRows;
  }

  static empty({
    async = false,
    affectedRows = null,
  }: { async?: boolean; affectedRows?: number | null } = {}): Result {
    if (async) {
      return FutureResult.wrap(
        new Result(EMPTY_ARRAY, EMPTY_ARRAY, EMPTY_HASH, { affectedRows }),
      ) as unknown as Result;
    } else {
      return new Result(EMPTY_ARRAY, EMPTY_ARRAY, EMPTY_HASH, { affectedRows }).freeze();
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

  get columnTypes(): ColumnTypes {
    if (this._columnTypes) {
      return (this._typesHash ??= (() => {
        const types: ColumnTypes = {};
        this.columns.forEach((name, index) => {
          const type = this._columnTypes![index] || defaultValue();
          types[name] = types[index] = type;
        });
        return Object.freeze(types);
      })());
    } else {
      return EMPTY_HASH_OBJECT;
    }
  }

  result(): Result {
    return this;
  }

  cancel(): Result {
    return this;
  }

  /** @missingRailsCall one? — CONVERGEABLE result-includes-enumerable-and-cast-values-asks-columns-one-p */
  castValues(
    typeOverrides: ColumnTypes | Hash<string, ColumnType> | ColumnType[] | null = null,
  ): unknown[] {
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
    this._hashRows = null;
  }

  freeze(): this {
    Object.freeze(this.hashRows());
    void this.indexedRows;
    void this.columnTypes;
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
    typeOverrides: ColumnTypes | Hash<string, ColumnType> | null,
  ): ColumnType {
    if (typeOverrides) {
      return fetch<ColumnType>(
        typeOverrides,
        name,
        block(() => this.columnType(name, index, null)),
      );
    } else if (this._columnTypes) {
      return this._columnTypes[index] || defaultValue();
    } else {
      return defaultValue();
    }
  }
}

const EMPTY_ARRAY = Object.freeze([]) as unknown as never[];
const EMPTY_HASH = EMPTY_ARRAY;
const EMPTY_HASH_OBJECT: ColumnTypes = Object.freeze({});

ActiveRecord.Result = Result;
Result.IndexedRow = IndexedRow;

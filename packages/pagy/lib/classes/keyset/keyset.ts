import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { JSON as RubyJSON } from "@blazetrails/ruby-compat/json";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toA } from "@blazetrails/ruby-compat/array";
import { include, isModuleIncluded, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjClassname, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { TypeError as RubyTypeError } from "@blazetrails/ruby-compat/type-error";

import { B64 } from "../../modules/b64.js";
import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";
import { InternalError } from "../exceptions.js";
import * as ActiveRecordAdapters from "./adapters/active-record.js";

type Cutoff = unknown[];
type KeysetMap = Record<string, string>;
type AdapterName = "ActiveRecord" | "Sequel";

export interface KeysetSet {
  model: { tableName: string | null };
  limit(value: number): { toArray(): Promise<unknown[]> };
}

class TypeError extends RubyTypeError {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Keyset {
  /** @internal */
  extractKeyset(): KeysetMap;
  /** @internal */
  keysetAttributesFrom(record: unknown): unknown;
  /** @internal */
  quotedIdentifiers(table: unknown): Promise<Record<string, string>> | Record<string, string>;
  /** @internal */
  typecast(attributes: Record<string, unknown>): Record<string, unknown>;
  /** @internal */
  ensureSelect(): void;
  /** @internal */
  applyWhere(predicate: unknown, arguments_: Record<string, unknown>): void;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Keyset extends Pagy {
  static readonly Adapters: Partial<Record<AdapterName, object>> = {
    ActiveRecord: ActiveRecordAdapters.ActiveRecord,
  };
  static readonly TypeError = TypeError;
  declare static Keynav: typeof import("./keynav.js").Keynav;
  declare static ActiveRecord: typeof Keyset;
  declare static Sequel: typeof Keyset;

  /** @internal */
  declare _set: KeysetSet;
  /** @internal */
  declare _keyset: KeysetMap;
  /** @internal */
  declare _identifiers: Record<string, string>;
  /** @internal */
  declare _records: unknown[];
  /** @internal */
  declare _more: boolean;
  /** @internal */
  declare _priorCutoff?: Cutoff | null;

  static async new<T extends Keyset>(
    this: { prototype: T },
    set: unknown,
    options: Options = {},
  ): Promise<T> {
    const self = this as unknown as typeof Keyset;
    const name = rbModName(self) ?? self.name;
    if (/(?:^|::)(?:ActiveRecord|Sequel)$/.test(name)) {
      self.mixInAdapter(name.split("::").at(-1) as AdapterName);
      const pagy = rbClassNewInstance<T>(this, set, options);
      pagy._identifiers = await pagy.quotedIdentifiers(pagy._set.model.tableName);

      pagy.assignPage();
      pagy.ensureSelect();
      pagy._records = await pagy.fetchRecords();
      void pagy.next;
      return pagy;
    }

    const constants = TopLevel as {
      ActiveRecord?: { Relation?: abstract new (...args: never[]) => unknown };
      Sequel?: { Dataset?: abstract new (...args: never[]) => unknown };
    };
    let adapter: AdapterName;
    if (
      constants.ActiveRecord?.Relation != null &&
      set instanceof constants.ActiveRecord.Relation
    ) {
      adapter = "ActiveRecord";
    } else if (constants.Sequel?.Dataset != null && set instanceof constants.Sequel.Dataset) {
      adapter = "Sequel";
    } else {
      throw new TypeError(
        `expected an ActiveRecord::Relation or Sequel::Dataset; got ${rbObjClassname(set)}`,
      );
    }

    const klass = self[adapter];
    klass.mixInAdapter(adapter);
    return (await klass.new(set, options)) as T;
  }

  static mixInAdapter(adapter: AdapterName): void {
    const adapterModule = this.Adapters[adapter]!;
    if (!isModuleIncluded(this, adapterModule)) include(this, adapterModule);
  }

  static decode(page: unknown): unknown {
    try {
      if (page != null && page !== false) {
        return RubyJSON.parse(B64.urlsafeDecode(page as string));
      }
      return null;
    } catch (error) {
      if (error instanceof RubyJSON.ParserError || error instanceof ArgumentError) return null;
      throw error;
    }
  }

  protected constructor(set: unknown, options: Options = {}) {
    super();
    this.assignOptions(options);
    this.assignAndCheck({ limit: 1 });
    this._set = set as KeysetSet;
    this._keyset = (this._options.keyset as KeysetMap) ?? this.extractKeyset();
    if (Object.keys(this._keyset).length === 0) {
      throw new InternalError("the set must be ordered");
    }
  }

  get records(): unknown[] {
    return this._records;
  }

  override get next(): unknown {
    void this.records;
    if (!this._more) return null;

    return (this._next ??= B64.urlsafeEncode(ActiveSupportJSON.encode(this.extractCutoff())));
  }

  /** @internal */
  override isKeyset(): boolean {
    return true;
  }

  /** @internal */
  assignPage(): void {
    const cutoff = Keyset.decode(this._options.page);
    if (Array.isArray(cutoff) && cutoff.length === Object.keys(this._keyset).length) {
      this._priorCutoff = cutoff;
    }
  }

  /** @internal */
  async fetchRecords(): Promise<unknown[]> {
    if (this._priorCutoff != null) {
      this.applyWhere(this.composePredicate(), this.argumentsFrom(this._priorCutoff));
    }
    const records = await this._set.limit(this._limit + 1).toArray();
    this._more = records.length > this._limit && records.pop() != null;
    return records;
  }

  /** @internal */
  composePredicate(prefix: string | null = null): string {
    const operator: Record<string, string> = { asc: ">", desc: "<" };
    const directions = Object.values(this._keyset);
    const identifier = this._identifiers;
    const placeholder = Object.fromEntries(
      Object.keys(this._keyset).map((column) => [column, `:${prefix ?? ""}${column}`]),
    );

    if (
      this._options.tupleComparison != null &&
      this._options.tupleComparison !== false &&
      (directions.every((d) => d === "asc") || directions.every((d) => d === "desc"))
    ) {
      return `(${Object.values(identifier).join(", ")}) ${operator[directions[0]]} (${Object.values(placeholder).join(", ")})`;
    }

    const keyset = toA(this._keyset) as [string, string][];
    const ors: string[] = [];
    while (keyset.length > 0) {
      const [column, direction] = keyset.pop()!;
      const ands = keyset.map(([k]) => `${identifier[k]} = ${placeholder[k]}`);
      ands.push(`${identifier[column]} ${operator[direction]} ${placeholder[column]}`);
      ors.push(`(${ands.join(" AND ")})`);
    }
    const query = ors.join(" OR ");

    if (!(Object.keys(this._keyset).length > 1)) return query;

    const [column, direction] = Object.entries(this._keyset)[0];
    const hint = `${identifier[column]} ${operator[direction]}= ${placeholder[column]}`;
    return `${hint} AND (${query})`;
  }

  /** @internal */
  argumentsFrom(cutoff: Cutoff, prefix: string | null = null): Record<string, unknown> {
    const attributes = this.typecast(
      Object.fromEntries(Object.keys(this._keyset).map((key, i) => [key, cutoff[i] ?? null])),
    );
    return prefix != null
      ? Object.fromEntries(Object.entries(attributes).map(([key, v]) => [`${prefix}${key}`, v]))
      : attributes;
  }

  /** @internal */
  extractCutoff(): Cutoff {
    const attributes = this.keysetAttributesFrom(this._records.at(-1));
    if (this._options.preSerialize != null) rbProcCall(this._options.preSerialize, attributes);
    const hash = attributes as { values?: () => Iterable<unknown> };
    return typeof hash.values === "function" ? [...hash.values()] : Object.values(hash);
  }
}

export class ActiveRecord extends Keyset {}
export class Sequel extends Keyset {}
Keyset.ActiveRecord = ActiveRecord;
Keyset.Sequel = Sequel;

Pagy.Keyset = Keyset;

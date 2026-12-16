import { Deduplicable } from "./deduplicable.js";
import type { ClassMethods } from "./deduplicable.js";
import { SqlTypeMetadata } from "./sql-type-metadata.js";
import { ConnectionAdapters } from "../namespaces.js";
import { humanize } from "@blazetrails/activesupport";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { ValueType } from "@blazetrails/activemodel";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Deduplicable` (`column.rb:8`); the class/interface merge is how a mixin surfaces on the type side.
export interface Column extends Included<typeof Deduplicable> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above.
export class Column {
  declare static registry: typeof ClassMethods.registry;

  name: string;
  castType: CastType | null;
  sqlTypeMetadata: SqlTypeMetadata | null;
  null: boolean;
  default: string | boolean | Uint8Array | null;
  defaultFunction: string | null;
  collation: string | null;
  comment: string | null;

  get precision(): number | null {
    return this.sqlTypeMetadata?.precision ?? null;
  }

  get scale(): number | null {
    return this.sqlTypeMetadata?.scale ?? null;
  }

  get limit(): number | null {
    return this.sqlTypeMetadata?.limit ?? null;
  }

  get type(): string | null {
    return this.sqlTypeMetadata?.type ?? null;
  }

  get sqlType(): string | null {
    return this.sqlTypeMetadata?.sqlType ?? null;
  }

  /** @inlinedFrom ActiveRecord::ConnectionAdapters::Deduplicable::ClassMethods#new rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/deduplicable.rb:13-15 */
  constructor(
    name: string,
    castType: CastType | null,
    defaultValue: string | boolean | Uint8Array | null,
    sqlTypeMetadata: SqlTypeMetadata | null = null,
    null_: boolean = true,
    defaultFunction: string | null = null,
    options: {
      collation?: string | null;
      comment?: string | null;
    } = {},
  ) {
    this.name = name;
    this.castType = castType;
    this.sqlTypeMetadata = sqlTypeMetadata;
    this.null = null_;
    this.default = defaultValue;
    this.defaultFunction = defaultFunction;
    this.collation = options.collation ?? null;
    this.comment = options.comment ?? null;
    if (new.target === Column || new.target === ConnectionAdapters.MySQL.Column)
      return this.deduplicate();
  }

  /** @internal */
  fetchCastType(connection: { lookupCastType(sqlType: string | null): CastType }): CastType {
    return this.castType || connection.lookupCastType(this.sqlType);
  }

  get hasDefault(): boolean {
    return this.default != null || this.defaultFunction != null;
  }

  isBigint(): boolean {
    return this.sqlType != null && /^bigint\b/i.test(this.sqlType);
  }

  humanName(): string {
    return humanize(this.name);
  }

  isAutoIncrementedByDb(): boolean {
    return false;
  }

  isAutoPopulated(): boolean {
    return this.isAutoIncrementedByDb() || this.defaultFunction != null;
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Column &&
      this.name === other.name &&
      rbEqual(this.castType, other.castType) &&
      (this.default ?? null) === (other.default ?? null) &&
      metadataEquals(this.sqlTypeMetadata, other.sqlTypeMetadata) &&
      this.null === other.null &&
      this.defaultFunction === other.defaultFunction &&
      this.collation === other.collation &&
      this.comment === other.comment
    );
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  hash(): number {
    return (
      rbHash(Column) ^
      rbHash(this.name) ^
      rbHash(Encoding.UTF_8) ^
      rbHash(this.castType) ^
      rbHash(this.default) ^
      rbHash(this.sqlTypeMetadata) ^
      rbHash(this.null) ^
      rbHash(this.defaultFunction) ^
      rbHash(this.collation) ^
      rbHash(this.comment)
    );
  }

  isVirtual(): boolean {
    return false;
  }

  /**
   * @internal
   * @inlinedFrom ActiveRecord::ConnectionAdapters::Deduplicable#deduplicated rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/deduplicable.rb:24-26
   */
  deduplicated(): this {
    if (this.sqlTypeMetadata) this.sqlTypeMetadata = this.sqlTypeMetadata.deduplicate();
    return Object.freeze(this);
  }

  initWith(coder: ColumnCoder): void {
    this.name = hashAref(coder, "name") as string;
    this.castType = hashAref(coder, "cast_type") as CastType | null;
    this.sqlTypeMetadata = hashAref(coder, "sql_type_metadata") as SqlTypeMetadata | null;
    this.null = hashAref(coder, "null") as boolean;
    this.default = hashAref(coder, "default") as string | boolean | Uint8Array | null;
    this.defaultFunction = hashAref(coder, "default_function") as string | null;
    this.collation = hashAref(coder, "collation") as string | null;
    this.comment = hashAref(coder, "comment") as string | null;
  }

  encodeWith(coder: ColumnCoder): void {
    coder["name"] = this.name;
    coder["cast_type"] = this.castType;
    coder["sql_type_metadata"] = this.sqlTypeMetadata;
    coder["null"] = this.null;
    coder["default"] = this.default;
    coder["default_function"] = this.defaultFunction;
    coder["collation"] = this.collation;
    coder["comment"] = this.comment;
  }
}

include(Column, Deduplicable);

/** @internal */
function metadataEquals(a: SqlTypeMetadata | null, b: SqlTypeMetadata | null): boolean {
  if (a === null || b === null) return a === b;
  return a.equals(b);
}

type CastType = ValueType;

export type ColumnCoder = Record<string, unknown>;

export class NullColumn extends Column {
  constructor(name: string) {
    super(name, null, null);
    if (new.target === NullColumn) return this.deduplicate();
  }
}

import "../../constants.mysql-schema-definitions.generated.js";
import {
  TableDefinition as AbstractTableDefinition,
  ColumnDefinition,
  IndexDefinition as AbstractIndexDefinition,
  Table as AbstractTable,
} from "../abstract/schema-definitions.js";
import type {
  ColumnMethodsBase,
  ColumnOptions,
  ColumnType,
  IdHashOptions,
  PrimaryKeyType,
} from "../abstract/schema-definitions.js";
import type { SchemaStatementsLike } from "../abstract/schema-statements-like.js";
import { type VisitorHostAdapter } from "./schema-creation.js";
import { include, included } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";

export interface ColumnMethods {
  blob(...names: string[]): unknown;
  blob(...args: [...names: string[], options: ColumnOptions]): unknown;
  tinyblob(...names: string[]): unknown;
  tinyblob(...args: [...names: string[], options: ColumnOptions]): unknown;
  mediumblob(...names: string[]): unknown;
  mediumblob(...args: [...names: string[], options: ColumnOptions]): unknown;
  longblob(...names: string[]): unknown;
  longblob(...args: [...names: string[], options: ColumnOptions]): unknown;
  tinytext(...names: string[]): unknown;
  tinytext(...args: [...names: string[], options: ColumnOptions]): unknown;
  mediumtext(...names: string[]): unknown;
  mediumtext(...args: [...names: string[], options: ColumnOptions]): unknown;
  longtext(...names: string[]): unknown;
  longtext(...args: [...names: string[], options: ColumnOptions]): unknown;
  unsignedInteger(...names: string[]): unknown;
  unsignedInteger(...args: [...names: string[], options: ColumnOptions]): unknown;
  unsignedBigint(...names: string[]): unknown;
  unsignedBigint(...args: [...names: string[], options: ColumnOptions]): unknown;
}

export const ColumnMethods: { [included]?: (base: ColumnMethodsBase) => void } = {};

ColumnMethods[included] = function (base: ColumnMethodsBase): void {
  base.defineColumnMethods(
    "blob",
    "tinyblob",
    "mediumblob",
    "longblob",
    "tinytext",
    "mediumtext",
    "longtext",
    "unsigned_integer",
    "unsigned_bigint",
  );
};

/** @internal */
export class IndexDefinition extends AbstractIndexDefinition {
  enabled: boolean;

  constructor(
    table: string,
    name: string,
    unique: boolean = false,
    columns: string | string[] = [],
    kwargs: ConstructorParameters<typeof AbstractIndexDefinition>[4] & { enabled?: boolean } = {},
  ) {
    const { enabled, ...rest } = kwargs;
    super(table, name, unique, columns, rest);
    this.enabled = "enabled" in kwargs ? enabled! : true;
  }

  override isDefinedFor(
    columns?: string | string[] | null,
    options: Parameters<AbstractIndexDefinition["isDefinedFor"]>[1] & { enabled?: boolean } = {},
  ): boolean {
    const { enabled, ...rest } = options;
    return super.isDefinedFor(columns, rest) && (enabled == null || this.enabled === enabled);
  }

  isDisabled(): boolean {
    return !this.enabled;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface below.
export class TableDefinition extends AbstractTableDefinition {
  readonly charset?: string;
  readonly collation?: string;

  constructor(
    conn: VisitorHostAdapter,
    name: string,
    options: {
      id?: boolean | PrimaryKeyType | IdHashOptions;
      charset?: string | null;
      collation?: string | null;
      primaryKey?: string | string[] | false;
      temporary?: boolean;
      ifNotExists?: boolean;
      as?: string;
      options?: string;
      comment?: string;
    } = {},
  ) {
    const { charset, collation, ...rest } = options;
    super(conn, name, rest);
    this.charset = charset ?? undefined;
    this.collation = collation ?? undefined;
  }

  override newColumnDefinition(
    name: string,
    type: ColumnType,
    options: ColumnOptions = {},
  ): ColumnDefinition {
    options = { ...options };
    let match: RegExpExecArray | null;
    if (type === "virtual") {
      type = options.type as ColumnType;
    } else if (type === "primary_key") {
      type = "integer";
      if (!rtest(options.limit)) options.limit = 8;
      options.primaryKey = true;
    } else if ((match = /^unsigned_(?<type>.+)$/.exec(type))) {
      type = match.groups!.type;
      options.unsigned = true;
    }

    return super.newColumnDefinition(name, type, options);
  }

  /** @internal */
  protected override validColumnDefinitionOptions(): string[] {
    return super
      .validColumnDefinitionOptions()
      .concat([
        "autoIncrement",
        "charset",
        "as",
        "size",
        "unsigned",
        "first",
        "after",
        "type",
        "stored",
      ]);
  }

  /** @internal */
  override aliasedTypes(_name: string, fallback: string): string {
    return fallback;
  }

  /** @internal */
  protected override integerLikePrimaryKeyType(
    type: ColumnType,
    options: ColumnOptions,
  ): ColumnType {
    if (options.autoIncrement !== false) {
      options.autoIncrement = true;
    }
    return type;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ColumnMethods` (`mysql/schema_definitions.rb:56`); the class/interface merge is how a mixin surfaces on the type side. */
export interface TableDefinition extends ColumnMethods {}

include(TableDefinition, ColumnMethods);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface below.
export class Table extends AbstractTable {
  constructor(tableName: string, schema: SchemaStatementsLike) {
    super(tableName, schema);
  }

  enableIndex(indexName: string): Promise<unknown> {
    return this._schema.enableIndex(this.name, indexName);
  }

  disableIndex(indexName: string): Promise<unknown> {
    return this._schema.disableIndex(this.name, indexName);
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ColumnMethods` (`mysql/schema_definitions.rb:102`); the class/interface merge is how a mixin surfaces on the type side. */
export interface Table extends ColumnMethods {}

include(Table, ColumnMethods);

import { ArgumentError } from "@blazetrails/activemodel";
import { isPlainObject, isPresent, reverseMergeBang } from "@blazetrails/activesupport";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjSingletonClass, rtest } from "@blazetrails/ruby-compat/object";
import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import { stringDelete } from "@blazetrails/ruby-compat/string/delete";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { prepend } from "@blazetrails/ruby-compat/include";
import { Current, Migration } from "../migration.js";
import * as Compatibility from "./compatibility.js";
import type { AbstractAdapter } from "../connection-adapters/abstract-adapter.js";
import * as ConnectionAdapters from "../connection-adapters/abstract/schema-definitions.js";
import type { CommentStatements } from "../connection-adapters/abstract/schema-statements.js";
import type { CommandRecorder as MigrationCommandRecorder } from "./command-recorder.js";
import type {
  AddForeignKeyOptions,
  AddIndexOptions,
  ColumnOptions,
  ColumnType,
} from "../connection-adapters/abstract/schema-definitions.js";

/** @inventedArm if — CONVERGEABLE migration-compatibility-find-stringifies-the-version-in-one-call */
export function find(version: string | number): unknown {
  version =
    typeof version === "number" && Number.isInteger(version) ? `${version}.0` : `${version}`;
  const name = `V${version.replaceAll(".", "_")}`;
  if (!Object.hasOwn(Compatibility, name)) {
    const versions = Object.keys(Compatibility)
      .filter((s) => /^V[0-9_]+$/.test(s))
      .map((s) => rbInspect(stringDelete(s, "V").replaceAll("_", ".")));
    throw new ArgumentError(
      `Unknown migration version ${rbInspect(version)}; expected one of ${versions.sort().join(", ")}`,
    );
  }
  return (Compatibility as Record<string, unknown>)[name];
}

export const V8_1 = Current;

export class V8_0 extends V8_1 {
  static RemoveForeignKeyColumnMatch = {
    removeForeignKey(
      this: object,
      fromTable: string,
      toTable?: string | null,
      options: Options = {},
    ) {
      options = { ...options, _skipColumnMatch: true };
      return rbCallSuper(
        this,
        V8_0.RemoveForeignKeyColumnMatch.removeForeignKey,
        fromTable,
        toTable,
        options,
      );
    },
  };

  static TableDefinition: Record<string, (...args: never[]) => unknown> = {
    removeForeignKey(this: object, toTable: string | null = null, options: Options = {}) {
      options = { ...options, _skipColumnMatch: true };
      return rbCallSuper(this, V8_0.TableDefinition.removeForeignKey, toTable, options);
    },
  };

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V8_0.TableDefinition);
    return super.compatibleTableDefinition(t);
  }
}

include(V8_0, V8_0.RemoveForeignKeyColumnMatch);

export class V7_2 extends V8_0 {}

export class V7_1 extends V7_2 {}

type Options = Record<string, unknown>;

export class V7_0 extends V7_1 {
  static LegacyIndexName = class LegacyIndexName {
    /** @internal */
    legacyIndexName(tableName: string, options: Options | string | string[]): string {
      if (typeof options === "object" && !Array.isArray(options)) {
        if (rtest(options.column)) {
          return `index_${tableName}_on_${[options.column].flat().join("_and_")}`;
        } else if (rtest(options.name)) {
          return options.name as string;
        } else {
          throw new ArgumentError("You must specify the index name");
        }
      } else {
        return this.legacyIndexName(tableName, this.indexNameOptions(options));
      }
    }

    /** @internal */
    indexNameOptions(columnNames: string | string[]): Options {
      if (this.isExpressionColumnName(columnNames)) {
        columnNames = ((columnNames as string).match(/\w+/g) ?? []).join("_");
      }

      return { column: columnNames };
    }

    /** @internal */
    isExpressionColumnName(columnName: unknown): boolean {
      return typeof columnName === "string" && /\W/.test(columnName);
    }
  };

  static TableDefinition: Record<string, (...args: never[]) => unknown> = {
    column(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, _skipValidateOptions: true };
      return rbCallSuper(this, V7_0.TableDefinition.column, name, type, options);
    },

    change(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, _skipValidateOptions: true };
      return rbCallSuper(this, V7_0.TableDefinition.change, name, type, options);
    },

    index(
      this: {
        name: string;
        legacyIndexName(tableName: string, options: string | string[]): string;
      },
      columnName: string | string[],
      options: AddIndexOptions = {},
    ) {
      if (options.name == null) {
        options = { ...options, name: this.legacyIndexName(this.name, columnName) };
      }
      return rbCallSuper(this, V7_0.TableDefinition.index, columnName, options);
    },

    references(this: object, ...args: unknown[]) {
      const last = args[args.length - 1];
      let options = (typeof last === "object" && last !== null ? args.pop() : {}) as Options;
      options = { ...options, _skipValidateOptions: true };
      return rbCallSuper(this, V7_0.TableDefinition.references, ...args, options);
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},
  };

  /** @internal */
  declare legacyIndexName: (tableName: string, options: Options | string | string[]) => string;

  override async addColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions & { ifNotExists?: boolean } = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    options = { ...options, _skipValidateOptions: true };
    await super.addColumn(tableName, columnName, type, options);
  }

  override async addIndex(
    tableName: string,
    columnName: string | string[],
    options: AddIndexOptions = {},
  ): Promise<unknown> {
    if (options.name == null) {
      options = { ...options, name: this.legacyIndexName(tableName, columnName) };
    }
    return await super.addIndex(tableName, columnName, options);
  }

  override async addReference(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    options = { ...options, _skipValidateOptions: true };
    await super.addReference(tableName, refName, options);
  }

  override async addBelongsTo(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    await this.addReference(tableName, refName, options);
  }

  override async createTable(
    tableName: string,
    options?: Parameters<Current["createTable"]>[1],
    fn?: Parameters<Current["createTable"]>[2],
  ): Promise<void> {
    if (typeof options === "function") [options, fn] = [{}, options];
    options = { ...options, _usesLegacyTableName: true, _skipValidateOptions: true } as Options;

    await super.createTable(tableName, options, fn);
  }

  override async renameTable(
    tableName: string,
    newName: string,
    options: Options = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    options = { ...options, _usesLegacyTableName: true, _usesLegacyIndexName: true };
    await super.renameTable(tableName, newName, options);
  }

  override async changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    options = { ...options, _skipValidateOptions: true };
    const connection = await this.connection;
    if (connection.adapterName === "Mysql2" || connection.adapterName === "Trilogy") {
      if (!rtest(options.collation)) options.collation = "no_collation";
    }
    await super.changeColumn(tableName, columnName, type, options);
  }

  override async changeColumnNull(
    tableName: string,
    columnName: string,
    allowNull: boolean,
    defaultValue?: unknown,
  ): Promise<void> {
    await super.changeColumnNull(tableName, columnName, !!allowNull, defaultValue);
  }

  override async disableExtension(
    name: string,
    options: { force?: "cascade" } = {},
  ): Promise<void> {
    if ((await this.connection).adapterName === "PostgreSQL") {
      options = { ...options, force: "cascade" };
    }
    await super.disableExtension(name, options);
  }

  override async addForeignKey(
    fromTable: string,
    toTable: string,
    options: AddForeignKeyOptions = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    if (
      (await this.connection).adapterName === "PostgreSQL" &&
      (options.deferrable as unknown) === true
    ) {
      options = { ...options, deferrable: "immediate" };
    }
    await super.addForeignKey(fromTable, toTable, options);
  }

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V7_0.TableDefinition);
    return super.compatibleTableDefinition(t);
  }
}

include(V7_0, V7_0.LegacyIndexName);
include(V7_0.TableDefinition, V7_0.LegacyIndexName);

export class V6_1 extends V7_0 {
  static PostgreSQLCompat = class PostgreSQLCompat {
    static compatibleTimestampType(type: ColumnType, connection: AbstractAdapter): ColumnType {
      if (connection.adapterName === "PostgreSQL") {
        return type === "datetime" ? "timestamp" : type;
      } else {
        return type;
      }
    }
  };

  override async addColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions & { ifNotExists?: boolean } = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    if (type === "datetime") {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
    }

    type = V6_1.PostgreSQLCompat.compatibleTimestampType(type, await this.connection);
    await super.addColumn(tableName, columnName, type, options);
  }

  override async changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    if (type === "datetime") {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
    }

    type = V6_1.PostgreSQLCompat.compatibleTimestampType(type, await this.connection);
    await super.changeColumn(tableName, columnName, type, options);
  }

  static override TableDefinition: Record<string, (...args: never[]) => unknown> = {
    newColumnDefinition(
      this: { conn: AbstractAdapter },
      name: string,
      type: ColumnType,
      options: Options = {},
    ) {
      type = V6_1.PostgreSQLCompat.compatibleTimestampType(type, this.conn);
      return rbCallSuper(this, V6_1.TableDefinition.newColumnDefinition, name, type, options);
    },

    change(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
      return rbCallSuper(this, V6_1.TableDefinition.change, name, type, options);
    },

    column(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
      return rbCallSuper(this, V6_1.TableDefinition.column, name, type, options);
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},
  };

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V6_1.TableDefinition);
    return super.compatibleTableDefinition(t);
  }
}

export class V6_0 extends V6_1 {
  static ReferenceDefinition: typeof ConnectionAdapters.ReferenceDefinition = class
    extends ConnectionAdapters.ReferenceDefinition
  {
    override indexOptions(_tableName: string): AddIndexOptions {
      return this.asOptions(this.index);
    }
  };

  static override TableDefinition: Record<string, (...args: never[]) => unknown> = {
    references(this: object, ...args: unknown[]) {
      const last = args[args.length - 1];
      let options = (typeof last === "object" && last !== null ? args.pop() : {}) as Options;
      options = { ...options, _usesLegacyReferenceIndexName: true };
      return rbCallSuper(this, V6_0.TableDefinition.references, ...args, options);
    },

    column(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
      return rbCallSuper(this, V6_0.TableDefinition.column, name, type, options);
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},
  };

  static {
    V6_0.TableDefinition.belongsTo = V6_0.TableDefinition.references;
  }

  override async addReference(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    if ((await this.connection).adapterName === "SQLite") {
      options = { ...options, type: "integer" };
    }

    options = { ...options, _usesLegacyReferenceIndexName: true };
    await super.addReference(tableName, refName, options);
  }

  override async addBelongsTo(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    await this.addReference(tableName, refName, options);
  }

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V6_0.TableDefinition);
    return super.compatibleTableDefinition(t);
  }
}

export class V5_2 extends V6_0 {
  static override TableDefinition: Record<string, (...args: never[]) => unknown> = {
    timestamps(this: object, options: Options = {}) {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
      return rbCallSuper(this, V5_2.TableDefinition.timestamps, options);
    },

    column(this: object, name: string, type: ColumnType, options: Options = {}) {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
      return rbCallSuper(this, V5_2.TableDefinition.column, name, type, options);
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},

    /** @internal */
    raiseOnDuplicateColumn(_name: string): void {},
  };

  static override CommandRecorder: Record<string, (...args: never[]) => unknown> = {
    invertTransaction(args: unknown[], block?: (...args: unknown[]) => unknown) {
      return ["transaction", args, block];
    },

    invertChangeColumnComment(args: unknown[]) {
      return ["changeColumnComment", args];
    },

    invertChangeTableComment(args: unknown[]) {
      return ["changeTableComment", args];
    },
  };

  override async addTimestamps(tableName: string, options: ColumnOptions = {}): Promise<void> {
    if (arguments.length > 2 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 1, 1);
    }
    options = {
      ...options,
      precision: rtest(options.precision) ? options.precision : null,
    };
    await super.addTimestamps(tableName, options);
  }

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V5_2.TableDefinition);
    return super.compatibleTableDefinition(t);
  }

  /** @internal */
  override async commandRecorder(): Promise<MigrationCommandRecorder> {
    const recorder = await super.commandRecorder();
    prepend(rbObjSingletonClass(recorder), V5_2.CommandRecorder);
    return recorder;
  }
}

export class V5_1 extends V5_2 {
  override async changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    const connection = await this.connection;
    if (connection.adapterName === "PostgreSQL") {
      const { default: _default, null: _null, comment, ...rest } = options as Options;
      await super.changeColumn(tableName, columnName, type, rest);
      if (Object.hasOwn(options, "default")) {
        await connection.changeColumnDefault(tableName, columnName, options.default);
      }
      if (Object.hasOwn(options, "null")) {
        await connection.changeColumnNull(tableName, columnName, options.null!, options.default);
      }
      if (Object.hasOwn(options, "comment")) {
        await (connection as unknown as CommentStatements).changeColumnComment(
          tableName,
          columnName,
          options.comment!,
        );
      }
    } else {
      await super.changeColumn(tableName, columnName, type, options);
    }
  }

  override async createTable(
    tableName: string,
    options?: Parameters<Current["createTable"]>[1],
    fn?: Parameters<Current["createTable"]>[2],
  ): Promise<void> {
    const connection = await this.connection;
    if (connection.adapterName === "Mysql2" || connection.adapterName === "Trilogy") {
      if (typeof options === "function") [options, fn] = [{}, options];
      await super.createTable(tableName, { options: "ENGINE=InnoDB", ...options }, fn);
    } else {
      await super.createTable(tableName, options, fn);
    }
  }
}

export class V5_0 extends V5_1 {
  static override TableDefinition: Record<string, (...args: never[]) => unknown> = {
    primaryKey(name: string, type: ColumnType = "primary_key", options: Options = {}) {
      if (type === "primary_key") type = "integer";
      return rbCallSuper(this, V5_0.TableDefinition.primaryKey, name, type, options);
    },

    references(this: object, ...args: unknown[]) {
      const last = args[args.length - 1];
      const options = (typeof last === "object" && last !== null ? args.pop() : {}) as Options;
      return rbCallSuper(this, V5_0.TableDefinition.references, ...args, {
        type: "integer",
        ...options,
      });
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},
  };

  static {
    V5_0.TableDefinition.belongsTo = V5_0.TableDefinition.references;
  }

  override async createTable(
    tableName: string,
    options?: Parameters<Current["createTable"]>[1],
    fn?: Parameters<Current["createTable"]>[2],
  ): Promise<void> {
    if (typeof options === "function") [options, fn] = [{}, options];
    options = { ...options };
    const connection = await this.connection;
    if (connection.adapterName === "PostgreSQL") {
      if (options.id === "uuid" && !Object.hasOwn(options, "default")) {
        options.default = "uuid_generate_v4()";
      }
    }

    if (!(["Mysql2", "Trilogy"].includes(connection.adapterName) && options.id === "bigint")) {
      if (
        (["integer", "bigint"] as unknown[]).includes(options.id) &&
        !Object.hasOwn(options, "default")
      ) {
        options.default = null;
      }
    }

    if (!Object.hasOwn(options, "id")) {
      options.id = "integer";
    }

    await super.createTable(tableName, options, fn);
  }

  override async createJoinTable(
    table1: string,
    table2: string,
    options?: Parameters<Current["createJoinTable"]>[2],
    fn?: Parameters<Current["createJoinTable"]>[3],
  ): Promise<void> {
    if (typeof options === "function") {
      fn = options;
      options = undefined;
    }
    const columnOptions = options?.columnOptions ?? {};
    reverseMergeBang(columnOptions, { type: "integer" });
    await super.createJoinTable(table1, table2, { ...options, columnOptions }, fn);
  }

  override async addColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options: ColumnOptions & { ifNotExists?: boolean } = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    if (type === "primary_key") {
      type = "integer";
      options = { ...options, primaryKey: true };
    } else if (type === "datetime") {
      options = { ...options, precision: rtest(options.precision) ? options.precision : null };
    }
    await super.addColumn(tableName, columnName, type, options);
  }

  override async addReference(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    await super.addReference(tableName, refName, { type: "integer", ...options });
  }

  override async addBelongsTo(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    await this.addReference(tableName, refName, options);
  }

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V5_0.TableDefinition);
    return super.compatibleTableDefinition(t);
  }
}

type RemoveIndexOptions = { column?: string | string[]; name?: string; ifExists?: boolean };

export class V4_2 extends V5_0 {
  static override TableDefinition: Record<string, (...args: never[]) => unknown> = {
    references(this: object, ...args: unknown[]) {
      const last = args[args.length - 1];
      const options = (typeof last === "object" && last !== null ? args.pop() : {}) as Options;
      return rbCallSuper(this, V4_2.TableDefinition.references, ...args, {
        ...options,
        index: options.index ?? false,
      });
    },

    timestamps(this: object, options: Options = {}) {
      if (options.null == null) options = { ...options, null: true };
      return rbCallSuper(this, V4_2.TableDefinition.timestamps, options);
    },

    /** @internal */
    raiseOnIfExistOptions(_options: Options): void {},
  };

  static {
    V4_2.TableDefinition.belongsTo = V4_2.TableDefinition.references;
  }

  override async addReference(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    options = { ...options, index: options.index ?? false };
    await super.addReference(tableName, refName, options);
  }

  override async addBelongsTo(
    tableName: string,
    refName: string,
    options: Parameters<Current["addReference"]>[2] = {},
  ): Promise<void> {
    await this.addReference(tableName, refName, options);
  }

  override async addTimestamps(tableName: string, options: ColumnOptions = {}): Promise<void> {
    if (arguments.length > 2 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 1, 1);
    }
    if (options.null == null) options = { ...options, null: true };
    await super.addTimestamps(tableName, options);
  }

  override async indexExists(
    tableName: string,
    columnName: string | string[],
    options: { unique?: boolean; name?: string; valid?: boolean } = {},
  ): Promise<boolean> {
    const columnNames = [columnName].flat().map(String);
    options = {
      ...options,
      name: isPresent(options.name)
        ? String(options.name)
        : (await this.connection).indexName(tableName, { column: columnNames }),
    };
    return super.indexExists(tableName, columnName, options);
  }

  override async removeIndex(
    tableName: string,
    columnName: string | string[] | RemoveIndexOptions | null = null,
    options: RemoveIndexOptions = {},
  ): Promise<unknown> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 1, 2);
    }
    if (!(typeof columnName === "string" || Array.isArray(columnName))) {
      options = { ...columnName, ...options };
      columnName = null;
    }

    options = { ...options, name: await this.indexNameForRemove(tableName, columnName, options) };
    return await super.removeIndex(tableName, columnName ?? undefined, options);
  }

  /** @internal */
  override compatibleTableDefinition<T>(t: T): T {
    prepend(rbObjSingletonClass(t as object), V4_2.TableDefinition);
    return super.compatibleTableDefinition(t);
  }

  /** @internal */
  async indexNameForRemove(
    tableName: string,
    columnName: string | string[] | null,
    options: RemoveIndexOptions,
  ): Promise<string> {
    const connection = await this.connection;
    const indexName = connection.indexName(tableName, columnName ?? options);

    if (!(await connection.indexNameExists(tableName, indexName))) {
      if (Object.hasOwn(options, "name")) {
        const { column, ...optionsWithoutColumn } = options;
        const indexNameWithoutColumn = connection.indexName(tableName, optionsWithoutColumn);

        if (await connection.indexNameExists(tableName, indexNameWithoutColumn)) {
          return indexNameWithoutColumn;
        }
      }

      throw new ArgumentError(`Index name '${indexName}' on table '${tableName}' does not exist`);
    }

    return indexName;
  }
}

Migration.Compatibility = Compatibility;

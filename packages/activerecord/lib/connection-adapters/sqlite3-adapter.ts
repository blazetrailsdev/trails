import { isPlainObject } from "@blazetrails/activesupport";
import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { SQLite3 } from "@blazetrails/sqlite3";
import "../constants.sqlite3-adapter.generated.js";
import { ConnectionAdapters } from "../namespaces.js";
import type { DatabaseConfig } from "../database-configurations/database-config.js";
import { sortByBang } from "@blazetrails/ruby-compat/array";
import { anybits } from "@blazetrails/ruby-compat/numeric";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbRegMatchP } from "@blazetrails/ruby-compat/regexp";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { runtime } from "@blazetrails/ruby-compat/process-adapter";
import type {
  DatabaseOptions,
  EngineOpenV2,
  Statement as SQLite3Statement,
} from "@blazetrails/sqlite3";
import { Pragmas } from "@blazetrails/sqlite3";
import { BusyException } from "@blazetrails/sqlite3";
import { Nodes, Visitors } from "@blazetrails/arel";
import type { AbstractAdapter as DatabaseAdapter } from "./abstract-adapter.js";
import type { AddReferenceOptions } from "./abstract/schema-definitions.js";
import type { InsertBuilder } from "../insert-all.js";
import type { SQLite3Config } from "./pool-config.js";
import { AbstractAdapter, Version } from "./abstract-adapter.js";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { Errno, SystemCallError } from "@blazetrails/ruby-compat/errno";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { rtest } from "@blazetrails/ruby-compat/object";
import { type SchemaCreation as SQLite3SchemaCreation } from "./sqlite3/schema-creation.js";
import { type NativeDatabaseTypes } from "./abstract/native-database-types.js";
import { type TableDefinition as SQLite3TableDefinition } from "./sqlite3/schema-definitions.js";
import {
  dataSourceSql as sqliteDataSourceSql,
  indexes as sqliteIndexes,
  newColumnFromField as sqliteNewColumnFromField,
  createSchemaDumper as sqliteCreateSchemaDumper,
  validTableDefinitionOptions as sqliteValidTableDefinitionOptions,
  validateIndexLengthBang as sqliteValidateIndexLengthBang,
  addForeignKey as sqliteAddForeignKey,
  removeForeignKey as sqliteRemoveForeignKey,
  checkConstraints as sqliteCheckConstraints,
  addCheckConstraint as sqliteAddCheckConstraint,
  removeCheckConstraint as sqliteRemoveCheckConstraint,
  virtualTableExists as sqliteVirtualTableExists,
  schemaCreation as sqliteSchemaCreation,
  createTableDefinition as sqliteCreateTableDefinition,
} from "./sqlite3/schema-statements.js";
import { StatementPool as GenericStatementPool } from "./statement-pool.js";
import {
  StatementInvalid,
  RecordNotUnique,
  InvalidForeignKey,
  CheckViolation,
  NotNullViolation,
  NoDatabaseError,
  ConnectionNotEstablished,
  StatementTimeout,
} from "../errors.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { TypeMap } from "../type/type-map.js";
import { DateTime as ARDateTimeType } from "../type/date-time.js";
import { IntegerType } from "@blazetrails/activemodel";
import {
  camelize,
  classAttribute,
  isBlank,
  runLoadHooks,
  safeConstantize,
  trailsRoot,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { eachWithObject, sortBy } from "@blazetrails/ruby-compat/enumerable";
import { rbRegSUnion } from "@blazetrails/ruby-compat/regexp";
import { toA, toH } from "@blazetrails/ruby-compat/array";
import {
  returningColumnValues as sqliteReturningColumnValues,
  buildTruncateStatement as sqliteBuildTruncateStatement,
  executeBatch as sqliteExecuteBatch,
  castResult as sqliteCastResult,
  affectedRows as sqliteAffectedRows,
  performQuery as sqlitePerformQuery,
  highPrecisionCurrentTimestamp as sqliteHighPrecisionCurrentTimestamp,
  beginDbTransaction as sqliteBeginDbTransaction,
  beginDeferredTransaction as sqliteBeginDeferredTransaction,
  beginIsolatedDbTransaction as sqliteBeginIsolatedDbTransaction,
  commitDbTransaction as sqliteCommitDbTransaction,
  execRollbackDbTransaction as sqliteExecRollbackDbTransaction,
  resetIsolationLevel as sqliteResetIsolationLevel,
  execute as sqliteExecute,
  defaultInsertValue as sqliteDefaultInsertValue,
  explain as sqliteExplain,
  isWriteQuery as sqliteIsWriteQuery,
} from "./sqlite3/database-statements.js";
import {
  quote as sqliteQuote,
  typeCast as sqliteTypeCast,
  quoteString as sqliteQuoteString,
  quoteDefaultExpression as sqliteQuoteDefaultExpression,
  quoteTableName,
  quoteColumnName,
  quoteTableNameForAssignment as sqliteQuoteTableNameForAssignment,
  unquotedTrue as sqliteUnquotedTrue,
  unquotedFalse as sqliteUnquotedFalse,
  quotedBinary as sqliteQuotedBinary,
  quotedTime as sqliteQuotedTime,
} from "./sqlite3/quoting.js";
import {
  CheckConstraintDefinition,
  ForeignKeyDefinition,
  type AddForeignKeyOptions,
  type ColumnType,
} from "./abstract/schema-definitions.js";
import { Column as Sqlite3Column } from "./sqlite3/column.js";
import { databaseCli } from "../active-record.js";

SQLite3.ForkSafety.suppressWarningsBang();

function isStructuredDefault(value: unknown): boolean {
  if (Array.isArray(value)) return true;
  if (value === null || typeof value !== "object" || value instanceof Nodes.SqlLiteral)
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

type SQLite3ConnectionParameters = SQLite3Config & {
  database: string;
  engine?: EngineOpenV2;
  resultsAsHash: true;
  defaultTransactionMode: "immediate";
  extensions: unknown[];
};

let sqlite3TypeMap: TypeMap | undefined;

export class SQLite3Adapter extends AbstractAdapter implements DatabaseAdapter {
  static override readonly ADAPTER_NAME = "SQLite";

  static newClient(
    this: typeof SQLite3Adapter,
    config: SQLite3ConnectionParameters,
  ): InstanceType<typeof SQLite3.Database> {
    try {
      return new SQLite3.Database(String(config.database), config as DatabaseOptions);
    } catch (error) {
      if (!(error instanceof Errno.ENOENT)) throw error;
      if (error.message.includes("No such file or directory")) {
        throw new NoDatabaseError();
      } else {
        throw error;
      }
    }
  }

  static override dbconsole(
    config: DatabaseConfig,
    options: { mode?: string; header?: boolean } = {},
  ): never {
    const args: string[] = [];
    if (rtest(options.mode)) args.push(`-${options.mode}`);
    if (options.header) args.push("-header");
    const root = trailsRoot();
    args.push(File.expandPath(config.database!, root != null ? root : undefined));
    return this.findCmdAndExec(databaseCli()["sqlite"], ...args);
  }

  declare static strictStringsByDefault: boolean;
  declare static SQLite3Integer: typeof SQLite3Integer;
  declare static isStrictStringsByDefault: () => boolean;

  static {
    classAttribute.call(this, "strictStringsByDefault", { default: false });
  }

  static nativeDatabaseTypes(): NativeDatabaseTypes {
    return SQLite3Adapter.NATIVE_DATABASE_TYPES;
  }

  /** @inventedArm if — PERMANENT */
  constructor(config: SQLite3Config) {
    super(config);

    this._memoryDatabase = false;
    const database = rbObjAsString(this._config.database);
    if (database === "") {
      throw new ArgumentError("No database file specified. Missing argument: database");
    } else if (database === ":memory:") {
      this._memoryDatabase = true;
    } else if (/^file:/.test(database)) {
    } else if (/^(libsql|https?|wss?):/.test(database)) {
    } else {
      if (trailsRoot() != null) {
        this._config.database = File.expandPath(this._config.database as string, trailsRoot());
      }
      const dirname = File.dirname(this._config.database as string);
      if (!File.isDirectory(dirname)) {
        try {
          FileUtils.mkdirP(dirname);
        } catch (error) {
          if (!(error instanceof SystemCallError)) throw error;
          throw new NoDatabaseError(undefined, { connectionPool: this.pool });
        }
      }
    }

    if (!("strict" in this._config)) {
      this._config.strict = SQLite3Adapter.strictStringsByDefault;
    }

    const extensions = fetch<unknown[]>(this._config, "extensions", []).map(
      (extension) => safeConstantize(extension as string) ?? extension,
    );

    this._connectionParameters = {
      ...(this._config as SQLite3Config),
      database: rbObjAsString(this._config.database),
      resultsAsHash: true,
      defaultTransactionMode: "immediate",
      extensions,
    };
  }

  /** @inventedArm if — PERMANENT */
  override async databaseExists(): Promise<boolean> {
    if (/^(libsql|https?|wss?):/.test(rbObjAsString(this._config.database))) {
      return super.databaseExists();
    }
    return (
      this._config.database === ":memory:" || File.isExist(rbObjAsString(this._config.database))
    );
  }

  override supportsDdlTransactions(): boolean {
    return true;
  }

  override supportsSavepoints(): boolean {
    return true;
  }

  override supportsTransactionIsolation(): boolean {
    return true;
  }

  override supportsPartialIndex(): boolean {
    return true;
  }

  async supportsExpressionIndex(): Promise<boolean> {
    return true;
  }
  override requiresReloading(): boolean {
    return true;
  }
  /** @internal */
  _connectionParameters: SQLite3ConnectionParameters;
  /** @internal */
  _memoryDatabase: boolean;
  /** @internal */
  declare _statements: StatementPool;

  override supportsForeignKeys(): boolean {
    return true;
  }

  static readonly NATIVE_DATABASE_TYPES: NativeDatabaseTypes = {
    primary_key: "integer PRIMARY KEY AUTOINCREMENT NOT NULL",
    string: { name: "varchar" },
    text: { name: "text" },
    integer: { name: "integer" },
    float: { name: "float" },
    decimal: { name: "decimal" },
    datetime: { name: "datetime" },
    time: { name: "time" },
    date: { name: "date" },
    binary: { name: "blob" },
    boolean: { name: "boolean" },
    json: { name: "json" },
  };

  static readonly DEFAULT_PRAGMAS: Readonly<Record<string, string | number | boolean>> = {
    foreign_keys: true,
    journal_mode: ":wal",
    synchronous: ":normal",
    mmap_size: 134217728,
    journal_size_limit: 67108864,
    cache_size: 2000,
  };

  override async supportsCheckConstraints(): Promise<boolean> {
    return true;
  }

  /** @internal */
  declare performQuery: typeof sqlitePerformQuery;

  declare highPrecisionCurrentTimestamp: typeof sqliteHighPrecisionCurrentTimestamp;

  override supportsViews(): boolean {
    return true;
  }

  override supportsDatetimeWithPrecision(): boolean {
    return true;
  }

  override async supportsJson(): Promise<boolean> {
    return true;
  }

  override async supportsCommonTableExpressions(): Promise<boolean> {
    return true;
  }

  supportsInsertReturning(): boolean {
    return (this.databaseVersion as Version).compare("3.35.0") >= 0;
  }

  /** @internal */
  _previousReadUncommitted: unknown = null;

  async supportsInsertOnConflict(): Promise<boolean> {
    return (await this.databaseVersion).compare("3.24.0") >= 0;
  }

  override async supportsInsertOnDuplicateSkip(): Promise<boolean> {
    return await this.supportsInsertOnConflict();
  }

  override async supportsInsertOnDuplicateUpdate(): Promise<boolean> {
    return await this.supportsInsertOnConflict();
  }

  override async supportsInsertConflictTarget(): Promise<boolean> {
    return await this.supportsInsertOnConflict();
  }

  override supportsConcurrentConnections(): boolean {
    return !this._memoryDatabase;
  }

  override async supportsVirtualColumns(): Promise<boolean> {
    return (await this.databaseVersion).compare("3.31.0") >= 0;
  }

  override isConnected(): boolean {
    return !(this._rawConnection == null || this._rawConnection.isClosed());
  }

  override async active(): Promise<boolean> {
    return this.lock.synchronize(async () => {
      if (this.isConnected()) {
        this.verifiedBang();
        return true;
      }
      return false;
    });
  }

  declare resetBang: AbstractAdapter["reconnectBang"];

  override async disconnectBang(): Promise<void> {
    await super.disconnectBang();

    await this.lock.synchronize(async () => {
      try {
        await this._rawConnection?.close();
      } catch {}
      this._rawConnection = null;
    });
  }

  override async supportsIndexSortOrder(): Promise<boolean> {
    return true;
  }

  async encoding(): Promise<string> {
    return String(
      await ((await this.anyRawConnection()) as InstanceType<typeof SQLite3.Database>).encoding(),
    );
  }

  override supportsExplain(): boolean {
    return true;
  }

  override supportsLazyTransactions(): boolean {
    return true;
  }

  override supportsDeferrableConstraints(): boolean {
    return true;
  }

  override async disableReferentialIntegrity<T>(fn: () => Promise<T>): Promise<T> {
    const oldForeignKeys = await this.queryValue("PRAGMA foreign_keys");
    const oldDeferForeignKeys = await this.queryValue("PRAGMA defer_foreign_keys");
    try {
      await this.execute("PRAGMA defer_foreign_keys = ON");
      await this.execute("PRAGMA foreign_keys = OFF");
      return await fn();
    } finally {
      await this.execute(`PRAGMA defer_foreign_keys = ${String(oldDeferForeignKeys)}`);
      await this.execute(`PRAGMA foreign_keys = ${String(oldForeignKeys)}`);
    }
  }

  override async checkAllForeignKeysValidBang(): Promise<void> {
    const sql = "PRAGMA foreign_key_check";
    const result = (await this.execute(sql))!;

    if (!isBlank(result)) {
      const tables = result.map((row) => row["table"]);
      throw new StatementInvalid(`Foreign key violations found: ${tables.join(", ")}`, {
        sql,
        connectionPool: this.pool,
      });
    }
  }

  async primaryKeys(tableName: string): Promise<string[]> {
    const pks = (await this.tableStructure(tableName)).filter((f) => Number(f["pk"]) > 0);
    return sortBy(pks, (f) => f["pk"]).map((f) => String(f["name"]));
  }

  async removeIndex(
    tableName: string,
    columnName?:
      string | string[] | { name?: string; column?: string | string[]; ifExists?: boolean },
    options: { name?: string; column?: string | string[]; ifExists?: boolean } = {},
  ): Promise<unknown> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 1, 2);
    }
    if (!(typeof columnName === "string" || Array.isArray(columnName))) {
      options = { ...columnName, ...options };
      columnName = undefined;
    }

    if (options.ifExists && !(await this.indexExists(tableName, columnName, options))) return;

    const indexName = await this.indexNameForRemove(tableName, columnName, options);

    return this.execQuery(`DROP INDEX ${quoteColumnName(indexName)}`);
  }

  async virtualTables(): Promise<Array<[string, [string, string]]>> {
    const query = "SELECT name, sql FROM sqlite_master WHERE sql LIKE 'CREATE VIRTUAL %';";

    return toA(
      eachWithObject(
        (await this.execQuery(query, "SCHEMA")).castValues() as unknown[][],
        new Map<string, [string, string]>(),
        (row, memo) => {
          const [tableName, sql] = row as [string, string];
          const [, moduleName, args] = SQLite3Adapter.VIRTUAL_TABLE_REGEX.exec(sql) ?? [];
          memo.set(tableName, [moduleName, args]);
        },
      ),
    );
  }

  override async createVirtualTable(
    tableName: string,
    moduleName: string,
    values: string[],
  ): Promise<void> {
    await this.execQuery(
      `CREATE VIRTUAL TABLE IF NOT EXISTS ${tableName} USING ${moduleName} (${values.join(", ")})`,
    );
  }

  async dropVirtualTable(
    tableName: string,
    _moduleName?: string,
    _values?: string[],
  ): Promise<void> {
    await this.dropTable(tableName);
  }

  async renameTable(
    tableName: string,
    newName: string,
    options: Record<string, unknown> = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    if (options._usesLegacyTableName == null || options._usesLegacyTableName === false) {
      this.validateTableLengthBang(newName);
    }
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    await this.schemaCache.clearDataSourceCacheBang(newName);
    await this.execQuery(
      `ALTER TABLE ${quoteTableName(tableName)} RENAME TO ${quoteTableName(newName)}`,
    );
    await this.renameTableIndexes(tableName, newName, options);
  }

  async addColumn(
    tableName: string,
    columnName: string,
    type: string,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    if (isInvalidAlterTableType(type, options ?? {})) {
      return this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
        definition.column(columnName, type, options ?? {});
      });
    }
    return super.addColumn(tableName, columnName, type, options);
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async removeColumn(
    tableName: string,
    columnName: string,
    _type?: string,
    _options: { ifExists?: boolean } = {},
  ): Promise<void> {
    if (arguments.length < 2 || arguments.length > 4 || !isPlainObject(_options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 3);
    }
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      definition.removeColumn(columnName);
      deleteForeignKeysForColumns(definition, [columnName]);
    });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async removeColumns(tableName: string, ...columnNames: string[]): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      for (const columnName of columnNames) {
        definition.removeColumn(columnName);
      }
      deleteForeignKeysForColumns(definition, columnNames);
    });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async changeColumnDefault(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    const newDefault = this.extractNewDefaultValue(defaultOrChanges);
    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      definition.get(columnName)!.options.default = newDefault;
    });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async changeColumnNull(
    tableName: string,
    columnName: string,
    null_: boolean,
    default_?: unknown,
  ): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    this.validateChangeColumnNullArgumentBang(null_);
    if (!null_ && default_ !== undefined) {
      const existing = (await this.columns(tableName)).find((c) => c.name === columnName);
      const serialized = this.serializeDefaultForColumn(default_, existing?.sqlType ?? null);
      const quotedDefault = this.quoteDefault(serialized);
      await this.internalExecQuery(
        `UPDATE ${quoteTableName(tableName)} SET ${quoteColumnName(columnName)} = ${quotedDefault} WHERE ${quoteColumnName(columnName)} IS NULL`,
      );
    }
    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      definition.get(columnName)!.options.null = null_;
    });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async changeColumn(
    tableName: string,
    columnName: string,
    type: string,
    options: Record<string, unknown> = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      definition.changeColumn(columnName, type, options ?? {});
    });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async renameColumn(tableName: string, columnName: string, newColumnName: string): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    const column = await this.columnFor(tableName, columnName);
    await this.alterTable(tableName, undefined, undefined, {
      rename: { [column.name]: newColumnName },
    });
    await this.renameColumnIndexes(tableName, column.name, newColumnName);
  }

  async addTimestamps(tableName: string, options: Record<string, unknown> = {}): Promise<void> {
    if (arguments.length > 2 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 1, 1);
    }
    options = { ...options };
    if (options["null"] == null) options["null"] = false;

    if (!("precision" in options)) {
      options["precision"] = 6;
    }

    await this.alterTable(tableName, undefined, undefined, undefined, (definition) => {
      definition.column("created_at", "datetime", options);
      definition.column("updated_at", "datetime", options);
    });
  }

  override async addReference(
    tableName: string,
    refName: string,
    options: AddReferenceOptions = {},
  ): Promise<void> {
    if (arguments.length > 3 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 2, 2);
    }
    return super.addReference(tableName, refName, { type: "integer", ...options });
  }

  override async addBelongsTo(
    tableName: string,
    refName: string,
    options: AddReferenceOptions = {},
  ): Promise<void> {
    return this.addReference(tableName, refName, options);
  }

  async foreignKeys(tableName: string): Promise<ForeignKeyDefinition[]> {
    const fkInfo = await this.internalExecQuery(
      `PRAGMA foreign_key_list(${this.quote(tableName)})`,
      "SCHEMA",
    );
    const fkDefs = toH<string[], "immediate" | "deferred" | false, string>(
      (await this.tableStructureSql(tableName)).filter(
        (columnString) =>
          columnString.startsWith("CONSTRAINT") && columnString.includes("FOREIGN KEY"),
      ),
      (fkString) => {
        const [, from, table, to] = [...(fkString.match(SQLite3Adapter.FK_REGEX) ?? [])];
        const [, mode] = [...(fkString.match(SQLite3Adapter.DEFERRABLE_REGEX) ?? [])];
        const deferred = (mode?.toLowerCase() as "immediate" | "deferred" | undefined) || false;
        return [[table, from, to], deferred];
      },
    );

    const groupedFk: Array<Array<Record<string, unknown>>> = [
      ...groupBy(fkInfo.toArray(), (row) => row["id"]).values(),
    ];
    for (const group of groupedFk) sortByBang(group, (row) => row["seq"]);
    return groupedFk.map((group) => {
      const row = group[0];
      const options: Partial<AddForeignKeyOptions> = {
        onDelete: this.extractForeignKeyAction(row["on_delete"] as string),
        onUpdate: this.extractForeignKeyAction(row["on_update"] as string),
        deferrable: fkDefs.get([row["table"], row["from"], row["to"]] as string[]),
      };

      if (group.length === 1) {
        options.column = row["from"] as string;
        options.primaryKey = row["to"] as string;
      } else {
        options.column = group.map((row) => row["from"] as string);
        options.primaryKey = group.map((row) => row["to"] as string);
      }
      return new ForeignKeyDefinition(tableName, row["table"] as string, options);
    });
  }

  override async buildInsertSql(insert: InsertBuilder): Promise<string> {
    let sql = `INSERT ${insert.into()} ${insert.valuesList()}`;

    if (insert.skipDuplicates()) {
      sql += ` ON CONFLICT ${insert.conflictTarget()} DO NOTHING`;
    } else if (insert.updateDuplicates()) {
      sql += ` ON CONFLICT ${insert.conflictTarget()} DO UPDATE SET `;
      const raw = insert.rawUpdateSql();
      if (raw) {
        sql += raw.toString();
      } else {
        sql += insert.touchModelTimestampsUnless((column) => `${column} IS excluded.${column}`);
        sql += insert
          .updatableColumns()
          .map((column) => `${column}=excluded.${column}`)
          .join(",");
      }
    }

    const ret = insert.returning();
    if (ret) sql += ` RETURNING ${ret}`;
    return sql;
  }

  isSharedCache(): boolean {
    return anybits(fetch(this._config, "flags", 0), SQLite3.Constants.Open.SHAREDCACHE);
  }

  override async getDatabaseVersion(): Promise<Version> {
    return new Version((await this.queryValue("SELECT sqlite_version(*)", "SCHEMA")) as string);
  }

  override async checkVersion(): Promise<void> {
    if ((await this.databaseVersion).compare("3.23.0") < 0) {
      throw new RuntimeError(
        `Your version of SQLite (${await this.databaseVersion}) is too old. Active Record supports SQLite >= 3.23.0.`,
      );
    }
  }

  /** @internal */
  static override initializeTypeMap(m: TypeMap): void {
    super.initializeTypeMap(m);
    this.registerClassWithLimit(m, /int/i, SQLite3Integer);
    this.registerClassWithPrecision(m, /datetime/i, ARDateTimeType);
    m.aliasType(/timestamp/i, "datetime");
  }

  /** @internal */
  bindParamsLength(): number {
    return 999;
  }

  /** @internal */
  private async tableStructure(tableName: string): Promise<Record<string, unknown>[]> {
    const structure = await this.tableInfo(tableName);
    if (!structure.length) {
      throw new StatementInvalid(`Could not find table '${tableName}'`, {
        connectionPool: this.pool,
      });
    }
    return await this.tableStructureWithCollation(tableName, structure);
  }

  /** @internal */
  private async columnDefinitions(tableName: string): Promise<Record<string, unknown>[]> {
    return this.tableStructure(tableName);
  }

  /** @internal */
  extractValueFromDefault(default_: string | null): string | boolean | Uint8Array | null {
    let m: RegExpExecArray | null;
    if (default_ == null || /^null$/im.test(default_)) {
      return null;
    } else if (/^false$/im.test(default_)) {
      return false;
    } else if (/^true$/im.test(default_)) {
      return true;
    } else if ((m = /^'([^|]*)'$/m.exec(default_))) {
      return m[1].replace(/''/g, "'");
    } else if ((m = /^"([^|]*)"$/m.exec(default_))) {
      return m[1].replace(/""/g, '"');
    } else if ((m = /^-?\d+(\.\d*)?$/.exec(default_))) {
      return m[0];
    } else if ((m = /x'(.*)'/.exec(default_))) {
      return Buffer.from(m[1], "hex");
    } else {
      return null;
    }
  }

  /** @internal */
  extractDefaultFunction(defaultValue: unknown, default_: string | null): string | null {
    return this.hasDefaultFunction(defaultValue, default_) ? default_ : null;
  }

  /** @internal */
  hasDefaultFunction(defaultValue: unknown, default_: string | null): boolean {
    return (
      !rtest(defaultValue) &&
      rbRegMatchP(/\w+\(.*\)|CURRENT_TIME|CURRENT_DATE|CURRENT_TIMESTAMP|\|\|/, default_)
    );
  }

  /** @internal */
  async alterTable(
    tableName: string,
    foreignKeys?: ForeignKeyDefinition[],
    checkConstraints?: CheckConstraintDefinition[],
    options: { rename?: Record<string, string> } = {},
    block?: (definition: SQLite3TableDefinition) => void,
  ): Promise<void> {
    const alteredTableName = `a${tableName}`;

    const fks = foreignKeys ?? (await this.foreignKeys(tableName));
    const checks = checkConstraints ?? (await this.checkConstraints(tableName));

    const caller = (definition: SQLite3TableDefinition): void => {
      const rename = options.rename ?? {};
      for (const fk of fks) {
        const column = rename[fk.options.column as string];
        if (column != null) {
          fk.options.column = column;
        }
        const toTable = this.stripTableNamePrefixAndSuffix(fk.toTable);
        definition.foreignKey(toTable, fk.options);
      }

      for (const chk of checks) {
        definition.checkConstraint(chk.expression, chk.options);
      }

      if (block) block(definition);
    };

    await this.disableReferentialIntegrity(async () => {
      await this.transaction(async () => {
        await this.moveTable(tableName, alteredTableName, { ...options, temporary: true });
        await this.moveTable(alteredTableName, tableName, {}, caller);
      });
    });
  }

  /** @internal */
  private async moveTable(
    from: string,
    to: string,
    options: { rename?: Record<string, string>; temporary?: boolean } = {},
    block?: (definition: SQLite3TableDefinition) => void,
  ): Promise<void> {
    await this.copyTable(from, to, options, block);
    await this.dropTable(from);
  }

  /** @internal */
  private async copyTable(
    from: string,
    to: string,
    options: {
      rename?: Record<string, string>;
      temporary?: boolean;
      force?: boolean | "cascade";
    } = {},
    block?: (definition: SQLite3TableDefinition) => void,
  ): Promise<void> {
    const fromPrimaryKey = await this.primaryKey(from);

    let definition!: SQLite3TableDefinition;
    await this.createTable(to, { ...options, id: false }, async (td) => {
      definition = td;
      if (Array.isArray(fromPrimaryKey)) definition.primaryKeys(fromPrimaryKey);

      for (const column of (await this.columns(from)) as Sqlite3Column[]) {
        const columnName = options.rename
          ? (options.rename[column.name] ?? column.name)
          : column.name;

        const columnOptions: Record<string, unknown> = {
          limit: column.limit,
          precision: column.precision,
          scale: column.scale,
          null: column.null,
          collation: column.collation,
          primaryKey: columnName === fromPrimaryKey,
        };

        if (column.isVirtual()) {
          columnOptions.as = column.defaultFunction;
          columnOptions.stored = column.isVirtualStored();
          columnOptions.type = column.type;
        } else if (column.hasDefault) {
          let defaultValue: unknown = column.fetchCastType(this).deserialize(column.default);
          if (defaultValue == null) defaultValue = () => column.defaultFunction;

          if (!column.isAutoIncrement()) {
            columnOptions.default = defaultValue;
          }
        }

        const columnType = column.isVirtual()
          ? "virtual"
          : column.isBigint()
            ? "bigint"
            : column.type;
        definition.column(columnName, columnType as ColumnType, columnOptions);
      }

      if (block) block(definition);
    });
    await this.copyTableIndexes(from, to, options.rename ?? {});

    const columnsToCopy = definition.columns
      .filter((col) => !("as" in (col.options as Record<string, unknown>)))
      .map((col) => col.name);
    await this.copyTableContents(from, to, columnsToCopy, options.rename ?? {});
  }

  /** @internal */
  private async copyTableIndexes(
    from: string,
    to: string,
    rename: Record<string, string> = {},
  ): Promise<void> {
    const idxRows = await this.indexes(from);
    for (const idx of idxRows) {
      let name = idx.name;
      if (to === `a${from}`) name = `t${name}`;
      else if (from === `a${to}`) name = name.slice(1);
      let cols: string[] | string;
      if (Array.isArray(idx.columns)) {
        const toCols = (await this.columns(to)).map((c) => c.name);
        cols = idx.columns.map((c) => rename[c] ?? c).filter((c) => toCols.includes(c));
      } else {
        cols = idx.columns;
      }
      if (!cols.length) continue;
      const escapedFrom = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const newName = name.replace(new RegExp(`(^|_)(${escapedFrom})_`, "g"), `$1${to}_`);
      const options: {
        name: string;
        internal: boolean;
        unique?: boolean;
        where?: string;
        order?: string | Record<string, string>;
      } = { name: newName, internal: true };
      if (idx.unique) options.unique = true;
      if (idx.where) options.where = idx.where;
      if (idx.orders) options.order = idx.orders;
      await this.addIndex(to, cols, options);
    }
  }

  /** @internal */
  private async copyTableContents(
    from: string,
    to: string,
    columns: string[],
    rename: Record<string, string> = {},
  ): Promise<void> {
    const columnMappings: Record<string, string> = Object.fromEntries(
      columns.map((name) => [name, name]),
    );
    for (const [srcCol, destCol] of Object.entries(rename)) columnMappings[destCol] = srcCol;
    const fromColumns = (await this.columns(from)).map((c) => c.name);
    columns = columns.filter((col) => fromColumns.includes(columnMappings[col]));
    const fromColumnsToCopy = columns.map((col) => columnMappings[col]);
    const quotedColumns = columns.map((col) => quoteColumnName(col)).join(", ");
    const quotedFromColumns = fromColumnsToCopy.map((col) => quoteColumnName(col)).join(", ");
    await this.internalExecQuery(
      `INSERT INTO ${quoteTableName(to)} (${quotedColumns}) SELECT ${quotedFromColumns} FROM ${quoteTableName(from)}`,
    );
  }

  /** @internal */
  override translateException(
    exception: unknown,
    { message, sql, binds }: { message: string; sql: string; binds: unknown[] },
  ): unknown {
    const exceptionMessage = (exception as Error).message;
    if (
      /(column(s)? .* (is|are) not unique|UNIQUE constraint failed: .*)/i.test(exceptionMessage)
    ) {
      return new RecordNotUnique(message, { sql, binds, connectionPool: this.pool });
    } else if (/(.* may not be NULL|NOT NULL constraint failed: .*)/i.test(exceptionMessage)) {
      return new NotNullViolation(message, { sql, binds, connectionPool: this.pool });
    } else if (/FOREIGN KEY constraint failed/i.test(exceptionMessage)) {
      return new InvalidForeignKey(message, { sql, binds, connectionPool: this.pool });
    } else if (/CHECK constraint failed: .*/i.test(exceptionMessage)) {
      return new CheckViolation(message, { sql, binds, connectionPool: this.pool });
    } else if (/called on a closed database/i.test(exceptionMessage)) {
      return new ConnectionNotEstablished(exception as Error, { connectionPool: this.pool });
    } else if (exception instanceof BusyException) {
      return new StatementTimeout(message, { sql, binds, connectionPool: this.pool });
    } else {
      return super.translateException(exception, { message, sql, binds });
    }
  }

  /** @internal */
  private async tableStructureWithCollation(
    tableName: string,
    basicStructure: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    const COLLATE_REGEX = /.*"(\w+)".*collate\s+"(\w+)".*/i;
    const AI_REGEX = /.*"(\w+)".+PRIMARY KEY AUTOINCREMENT/i;
    const GENERATED_REGEX = /.*"(\w+)".+GENERATED ALWAYS AS \((.+)\) (?:STORED|VIRTUAL)/i;
    const columnStrings = await this.tableStructureSql(
      tableName,
      basicStructure.map((column) => String(column["name"])),
    );
    if (!columnStrings.length) return basicStructure.map((c) => ({ ...c }));
    const collationHash: Record<string, string> = {};
    const autoIncrements: Record<string, boolean> = {};
    const generatedColumns: Record<string, string> = {};
    for (const columnString of columnStrings) {
      const cm = COLLATE_REGEX.exec(columnString);
      if (cm) collationHash[cm[1]] = cm[2];
      const aim = AI_REGEX.exec(columnString);
      if (aim) autoIncrements[aim[1]] = true;
      const gm = GENERATED_REGEX.exec(columnString);
      if (gm) generatedColumns[gm[1]] = gm[2];
    }
    return basicStructure.map((col) => {
      const name = String(col["name"]);
      const out: Record<string, unknown> = { ...col };
      if (collationHash[name] !== undefined) out["collation"] = collationHash[name];
      if (autoIncrements[name]) out["auto_increment"] = true;
      if (generatedColumns[name] !== undefined) out["dflt_value"] = generatedColumns[name];
      return out;
    });
  }

  /** @internal */
  private async tableStructureSql(tableName: string, columnNames?: string[]): Promise<string[]> {
    if (!columnNames) {
      const columnInfo = await this.tableInfo(tableName);
      columnNames = columnInfo.map((column) => String(column["name"]));
    }
    const sql = `SELECT sql FROM
  (SELECT * FROM sqlite_master UNION ALL
   SELECT * FROM sqlite_temp_master)
WHERE type = 'table' AND name = ${this.quote(tableName)}
`;
    const result = (await this.queryValue(sql, "SCHEMA")) as string | null;

    if (!result) return [];

    const match = SQLite3Adapter.UNQUOTED_OPEN_PARENS_REGEX.exec(result);
    const partition = match
      ? [result.slice(0, match.index), match[0], result.slice(match.index + match[0].length)]
      : [result, "", ""];
    return partition
      .at(-1)!
      .replace(SQLite3Adapter.FINAL_CLOSE_PARENS_REGEX, "")
      .split(new RegExp(`,(?=\\s(?:CONSTRAINT|"(?:${rbRegSUnion(columnNames).source})"))`, "i"))
      .map((columnString) => columnString.trim());
  }

  /** @internal */
  private async tableInfo(tableName: string): Promise<Record<string, unknown>[]> {
    const pragma = (await this.supportsVirtualColumns()) ? "table_xinfo" : "table_info";
    return (
      await this.internalExecQuery(`PRAGMA ${pragma}(${quoteTableName(tableName)})`, "SCHEMA", [], {
        allowRetry: true,
      })
    ).toArray();
  }

  /** @internal */
  override arelVisitor(): Visitors.ToSql {
    return new Visitors.SQLite(this);
  }

  /** @internal */
  override buildStatementPool(): StatementPool {
    return new StatementPool(
      SQLite3Adapter.typeCastConfigToInteger(this._config.statementLimit) as number,
    );
  }

  /**
   * @internal
   * @inventedArm resolveEngine — PERMANENT
   */
  private async connect(): Promise<void> {
    this._connectionParameters.engine ??= await SQLite3Adapter.resolveEngine(this._config);
    try {
      this._rawConnection = (this.constructor as typeof SQLite3Adapter).newClient(
        this._connectionParameters,
      );
    } catch (ex) {
      if (!(ex instanceof ConnectionNotEstablished)) throw ex;
      throw ex.setPool(this.pool);
    }
  }

  /** @internal */
  override async reconnect(): Promise<void> {
    if (await this.active()) {
      try {
        await this._rawConnection!.rollback();
      } catch {}
    } else {
      await this.connect();
    }
  }

  /** @internal */
  override async configureConnection(): Promise<void> {
    if (rtest(this._config["timeout"])) {
      const timeout = SQLite3Adapter.typeCastConfigToInteger(this._config["timeout"]);
      if (typeof timeout !== "number" || !Number.isInteger(timeout)) {
        throw new TypeError(`timeout must be integer, not ${String(timeout)}`);
      }
      this._rawConnection!.setBusyHandlerTimeout(timeout);
    }

    await super.configureConnection();

    const pragmas = fetch<Record<string, string | number | boolean>>(this._config, "pragmas", {});
    for (const [pragma, value] of Object.entries({
      ...SQLite3Adapter.DEFAULT_PRAGMAS,
      ...pragmas,
    })) {
      const setter = `set${camelize(pragma)}`;
      if (
        Object.hasOwn(Pragmas, setter) &&
        setter !== "setBooleanPragma" &&
        setter !== "setEnumPragma" &&
        setter !== "setIntPragma"
      ) {
        await (
          this._rawConnection![setter as keyof typeof this._rawConnection] as (
            value: unknown,
          ) => unknown
        ).call(this._rawConnection!, value);
      } else {
        console.warn(`Unknown SQLite pragma: ${pragma}`);
      }
    }
  }

  static readonly VIRTUAL_TABLE_REGEX = /USING\s+(\w+)\s*\((.*)\)/i;

  /** @perf 5% — PERMANENT */
  private static _columnNameMatcher: RegExp | null = null;

  static columnNameMatcher(): RegExp {
    return (SQLite3Adapter._columnNameMatcher ??= SQLite3Adapter._columnNameMatcherBuild());
  }

  private static _columnNameMatcherBuild(): RegExp {
    const id = String.raw`(?:\w+|"(?:[^"]|"")*")`;
    const col = String.raw`(?:${id}\.)?${id}`;
    const fn2 = String.raw`\w+\(\s*(?:\*|${col})?\s*\)`;
    const fn1 = String.raw`\w+\(\s*(?:\*|${col}|${fn2})?\s*\)`;
    const expr = String.raw`(?:${col}|${fn1})`;
    const aliased = String.raw`${expr}(?:(?:\s+AS)?\s+${id})?`;
    return new RegExp(`^${aliased}(?:\\s*,\\s*${aliased})*$`, "i");
  }

  /** @perf 5% — PERMANENT */
  private static _columnNameWithOrderMatcher: RegExp | null = null;

  static columnNameWithOrderMatcher(): RegExp {
    return (SQLite3Adapter._columnNameWithOrderMatcher ??=
      SQLite3Adapter._columnNameWithOrderMatcherBuild());
  }

  private static _columnNameWithOrderMatcherBuild(): RegExp {
    const id = String.raw`(?:\w+|"(?:[^"]|"")*")`;
    const col = String.raw`(?:${id}\.)?${id}`;
    const fn2 = String.raw`\w+\(\s*(?:\*|${col})?\s*\)`;
    const fn1 = String.raw`\w+\(\s*(?:\*|${col}|${fn2})?\s*\)`;
    const expr = String.raw`(?:${col}|${fn1})`;
    const ordered = String.raw`${expr}(?:\s+COLLATE\s+(?:\w+|"\w+"))?(?:\s+ASC|\s+DESC)?(?:\s+NULLS\s+(?:FIRST|LAST))?`;
    return new RegExp(`^${ordered}(?:\\s*,\\s*${ordered})*$`, "i");
  }

  static override quoteColumnName = quoteColumnName;

  static override quoteTableName = quoteTableName;

  /** @internal */
  declare _rawConnection: InstanceType<typeof SQLite3.Database> | null;

  private static readonly FK_REGEX =
    /.*FOREIGN KEY\s+\("([^"]+)"\)\s+REFERENCES\s+"(\w+)"\s+\("(\w+)"\)/;
  private static readonly DEFERRABLE_REGEX = /DEFERRABLE INITIALLY (\w+)/;

  private serializeDefaultForColumn(value: unknown, sqlType: string | null | undefined): unknown {
    if (!sqlType || !isStructuredDefault(value)) return value;
    const castType = this.lookupCastType(sqlType) as { serialize?(v: unknown): unknown };
    return typeof castType.serialize === "function" ? castType.serialize(value) : value;
  }

  private static readonly UNQUOTED_OPEN_PARENS_REGEX = /\((?![^'"]*['"][^'"]*$)/;
  private static readonly FINAL_CLOSE_PARENS_REGEX = /\);*$/;

  private quoteDefault(value: unknown): string {
    if (value === null) return "NULL";
    if (typeof value === "string") return `'${sqliteQuoteString(value)}'`;
    if (typeof value === "number") return String(value);
    if (typeof value === "boolean") return value ? "1" : "0";
    if (typeof value === "function") return String(value());
    // boundary: defensive Date branch in SQLite adapter literal quoting.
    if (value instanceof globalThis.Date) return `'${sqliteQuoteString(value.toISOString())}'`;
    if (typeof (value as any)?.toSql === "function") return String((value as any).toSql());
    return `'${sqliteQuoteString(String(value))}'`;
  }

  /** @internal */
  private static async resolveEngine(config: SQLite3Config): Promise<EngineOpenV2> {
    switch (config.adapter ?? "sqlite3") {
      case "sqlite3":
        if (runtime() === "bun")
          return (await import("@blazetrails/sqlite3/engine/bun-sqlite")).engine;
        return (await import("@blazetrails/sqlite3/engine/better-sqlite3")).engine;
      case "bun-sqlite":
        return (await import("@blazetrails/sqlite3/engine/bun-sqlite")).engine;
      case "node-sqlite":
        return (await import("@blazetrails/sqlite3/engine/node-sqlite")).engine;
      case "expo-sqlite":
        return (await import("@blazetrails/sqlite3/engine/expo-sqlite")).engine;
      case "libsql":
        return (await import("@blazetrails/sqlite3/engine/libsql")).engine;
      case "libsql-remote":
        return (await import("@blazetrails/sqlite3/engine/libsql")).remoteEngine({
          ...config.driverOptions,
        });
      case "libsql-replica": {
        const { replicaEngine, buildReplicaOptions } =
          await import("@blazetrails/sqlite3/engine/libsql");
        return replicaEngine(buildReplicaOptions(config.driverOptions));
      }
      default:
        throw new LoadError(
          `No SQLite engine is registered for the '${config.adapter}' adapter. Pass an \`engine\` in the adapter config.`,
        );
    }
  }

  static override get TYPE_MAP(): TypeMap {
    return (sqlite3TypeMap ??= (() => {
      const m = new TypeMap();
      SQLite3Adapter.initializeTypeMap(m);
      return m;
    })());
  }

  static override readonly EXTENDED_TYPE_MAPS: InstanceType<
    typeof Concurrent.Map<Record<string, unknown>, unknown>
  > = new Concurrent.Map();
}

export class StatementPool extends GenericStatementPool<SQLite3Statement> {
  override async reset(): Promise<void> {
    return this.clear();
  }

  /** @internal */
  protected override async dealloc(stmt: SQLite3Statement): Promise<void> {
    if (!stmt.isClosed()) await stmt.close();
  }
}

export class SQLite3Integer extends IntegerType {
  protected override _limit(): number {
    return this.limit ?? 8;
  }
}

/** @internal */
function deleteForeignKeysForColumns(
  definition: SQLite3TableDefinition,
  columnNames: string[],
): void {
  for (let i = definition.foreignKeys.length - 1; i >= 0; i--) {
    const fkColumn = definition.foreignKeys[i].column;
    if (!Array.isArray(fkColumn) && columnNames.includes(fkColumn)) {
      definition.foreignKeys.splice(i, 1);
    }
  }
}

/** @internal */
function isInvalidAlterTableType(type: string, options: Record<string, unknown>): boolean {
  return (
    type === "primary_key" ||
    Boolean(options["primaryKey"]) ||
    (options["null"] === false && options["default"] == null) ||
    (type === "virtual" && Boolean(options["stored"]))
  );
}

SQLite3Adapter.prototype.resetBang = SQLite3Adapter.prototype.reconnectBang;
SQLite3Adapter.prototype.beginDbTransaction = sqliteBeginDbTransaction;
SQLite3Adapter.prototype.beginDeferredTransaction = sqliteBeginDeferredTransaction;
SQLite3Adapter.prototype.beginIsolatedDbTransaction = sqliteBeginIsolatedDbTransaction;
SQLite3Adapter.prototype.commitDbTransaction = sqliteCommitDbTransaction;
SQLite3Adapter.prototype.execRollbackDbTransaction = sqliteExecRollbackDbTransaction;
SQLite3Adapter.prototype.resetIsolationLevel = sqliteResetIsolationLevel;
SQLite3Adapter.prototype.execute = sqliteExecute;
Object.defineProperty(SQLite3Adapter.prototype, "schemaCreation", {
  get: sqliteSchemaCreation,
  configurable: true,
});
SQLite3Adapter.prototype.createTableDefinition = sqliteCreateTableDefinition;
SQLite3Adapter.prototype.defaultInsertValue = sqliteDefaultInsertValue;
SQLite3Adapter.prototype.explain = sqliteExplain;
SQLite3Adapter.prototype.isWriteQuery = sqliteIsWriteQuery;

SQLite3Adapter.prototype.performQuery = sqlitePerformQuery;
SQLite3Adapter.prototype.highPrecisionCurrentTimestamp = sqliteHighPrecisionCurrentTimestamp;
SQLite3Adapter.prototype.castResult = sqliteCastResult;
SQLite3Adapter.prototype.affectedRows = sqliteAffectedRows;
SQLite3Adapter.prototype.executeBatch = sqliteExecuteBatch;
SQLite3Adapter.prototype.buildTruncateStatement = sqliteBuildTruncateStatement;
SQLite3Adapter.prototype.returningColumnValues = sqliteReturningColumnValues;
SQLite3Adapter.prototype.quote = sqliteQuote;
SQLite3Adapter.prototype.quoteString = sqliteQuoteString;
SQLite3Adapter.prototype.quoteDefaultExpression = sqliteQuoteDefaultExpression;
SQLite3Adapter.prototype.quoteTableNameForAssignment = sqliteQuoteTableNameForAssignment;
SQLite3Adapter.prototype.quotedBinary = sqliteQuotedBinary;
SQLite3Adapter.prototype.unquotedTrue = sqliteUnquotedTrue;
SQLite3Adapter.prototype.unquotedFalse = sqliteUnquotedFalse;
SQLite3Adapter.prototype.quotedTime = sqliteQuotedTime;
SQLite3Adapter.prototype.typeCast = sqliteTypeCast;
SQLite3Adapter.prototype.createSchemaDumper = sqliteCreateSchemaDumper;
SQLite3Adapter.prototype.indexes = sqliteIndexes;
SQLite3Adapter.prototype.virtualTableExists = sqliteVirtualTableExists;
SQLite3Adapter.prototype.dataSourceSql = sqliteDataSourceSql;
SQLite3Adapter.prototype.newColumnFromField = sqliteNewColumnFromField;
SQLite3Adapter.prototype.validTableDefinitionOptions = sqliteValidTableDefinitionOptions;
SQLite3Adapter.prototype.validateIndexLengthBang = sqliteValidateIndexLengthBang;
SQLite3Adapter.prototype.checkConstraints = sqliteCheckConstraints;
SQLite3Adapter.prototype.addForeignKey = sqliteAddForeignKey;
SQLite3Adapter.prototype.removeForeignKey = sqliteRemoveForeignKey;
SQLite3Adapter.prototype.addCheckConstraint = sqliteAddCheckConstraint;
SQLite3Adapter.prototype.removeCheckConstraint = sqliteRemoveCheckConstraint;

/** @internal */
export interface SQLite3Adapter {
  get schemaCreation(): SQLite3SchemaCreation;
  /** @internal */
  createTableDefinition(name: string, options?: Record<string, unknown>): SQLite3TableDefinition;
  get databaseVersion(): Version | Promise<Version>;
  beginDbTransaction: typeof sqliteBeginDbTransaction;
  beginDeferredTransaction: typeof sqliteBeginDeferredTransaction;
  beginIsolatedDbTransaction: typeof sqliteBeginIsolatedDbTransaction;
  commitDbTransaction: typeof sqliteCommitDbTransaction;
  execRollbackDbTransaction: typeof sqliteExecRollbackDbTransaction;
  resetIsolationLevel: typeof sqliteResetIsolationLevel;
  execute: typeof sqliteExecute;
  defaultInsertValue: typeof sqliteDefaultInsertValue;
  explain: typeof sqliteExplain;
  isWriteQuery: typeof sqliteIsWriteQuery;
  /** @internal */
  castResult: typeof sqliteCastResult;
  /** @internal */
  affectedRows: typeof sqliteAffectedRows;
  /** @internal */
  executeBatch: typeof sqliteExecuteBatch;
  /** @internal */
  buildTruncateStatement: typeof sqliteBuildTruncateStatement;
  /** @internal */
  returningColumnValues: typeof sqliteReturningColumnValues;
  quote: typeof sqliteQuote;
  quoteString: typeof sqliteQuoteString;
  quoteDefaultExpression: typeof sqliteQuoteDefaultExpression;
  quoteTableNameForAssignment: typeof sqliteQuoteTableNameForAssignment;
  quotedBinary: typeof sqliteQuotedBinary;
  unquotedTrue: typeof sqliteUnquotedTrue;
  unquotedFalse: typeof sqliteUnquotedFalse;
  quotedTime: typeof sqliteQuotedTime;
  typeCast: typeof sqliteTypeCast;
  createSchemaDumper: typeof sqliteCreateSchemaDumper;
  indexes: typeof sqliteIndexes;
  virtualTableExists: typeof sqliteVirtualTableExists;
  /** @internal */
  dataSourceSql: typeof sqliteDataSourceSql;
  /** @internal */
  newColumnFromField: typeof sqliteNewColumnFromField;
  /** @internal */
  validTableDefinitionOptions: typeof sqliteValidTableDefinitionOptions;
  /** @internal */
  validateIndexLengthBang: typeof sqliteValidateIndexLengthBang;
  checkConstraints: typeof sqliteCheckConstraints;
  addForeignKey: typeof sqliteAddForeignKey;
  removeForeignKey: typeof sqliteRemoveForeignKey;
  addCheckConstraint: typeof sqliteAddCheckConstraint;
  removeCheckConstraint: typeof sqliteRemoveCheckConstraint;
}

runLoadHooks("active_record_sqlite3adapter", SQLite3Adapter);

ConnectionAdapters.SQLite3Adapter = SQLite3Adapter;
SQLite3Adapter.SQLite3Integer = SQLite3Integer;

declare module "../namespaces.js" {
  interface ConnectionAdapterClasses {
    SQLite3Adapter: typeof SQLite3Adapter;
  }
  interface SQLite3Namespace {
    DatabaseStatements: typeof import("./sqlite3/database-statements.js");
  }
}

declare module "./pool-config.js" {
  interface SQLite3Config {
    engine?: EngineOpenV2;
  }
}

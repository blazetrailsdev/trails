import "../constants.abstract-mysql-adapter.generated.js";
import type {
  DatabaseConfig,
  DatabaseConfigOptions,
} from "../database-configurations/database-config.js";
import {
  defaultInsertValue as mysqlDefaultInsertValue,
  isWriteQuery as mysqlIsWriteQuery,
  maxAllowedPacket as mysqlMaxAllowedPacket,
  returningColumnValues as mysqlReturningColumnValues,
  buildExplainClause as mysqlBuildExplainClause,
  explain as mysqlExplain,
} from "./mysql/database-statements.js";
import type { ExplainOption } from "./abstract/database-statements.js";
import { sortByBang, first } from "@blazetrails/ruby-compat/array";
import { except, fetch } from "@blazetrails/ruby-compat/hash";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { rbInspect, rbObjAsString as toS } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { Result } from "../result.js";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { rtest } from "@blazetrails/ruby-compat/object";
import { transactionIsolationLevels } from "./abstract/database-statements.js";
import type { InsertBuilder } from "../insert-all.js";
import { AbstractAdapter, Version } from "./abstract-adapter.js";
import type { Column } from "./column.js";
import {
  ConnectionFailed,
  ConnectionNotEstablished,
  DatabaseAlreadyExists,
  DatabaseVersionError,
  Deadlocked,
  InvalidForeignKey,
  LockWaitTimeout,
  MismatchedForeignKey,
  type MismatchedForeignKeyOptions,
  NotNullViolation,
  CheckViolation,
  QueryCanceled,
  RangeError as ARRangeError,
  NotImplementedError,
  RecordNotUnique,
  StatementInvalid,
  SQLWarning,
  StatementTimeout,
  ValueTooLong,
} from "../errors.js";
import type * as Arel from "@blazetrails/arel";
import { sql as arelSql, Nodes, Visitors, type ArelNode } from "@blazetrails/arel";
import { StatementPool as ConnectionStatementPool } from "./statement-pool.js";
import type { SchemaCreation as MysqlSchemaCreation } from "./mysql/schema-creation.js";
import {
  type EscapeState,
  typeCast as mysqlTypeCast,
  castBoundValue as mysqlCastBoundValue,
  quotedBinary as mysqlQuotedBinary,
  unquoteIdentifier as mysqlUnquoteIdentifier,
  columnNameMatcher as mysqlColumnNameMatcher,
  columnNameWithOrderMatcher as mysqlColumnNameWithOrderMatcher,
  quoteTableName as mysqlQuoteTableName,
  quoteColumnName as mysqlQuoteColumnName,
  unquotedTrue as mysqlUnquotedTrue,
  unquotedFalse as mysqlUnquotedFalse,
} from "./mysql/quoting.js";
import {
  ChangeColumnDefinition,
  ChangeColumnDefaultDefinition,
  CheckConstraintDefinition,
  CreateIndexDefinition,
  ForeignKeyDefinition,
} from "./abstract/schema-definitions.js";
import type {
  AddForeignKeyOptions,
  AddIndexOptions,
  RemoveIndexOptions,
  ColumnOptions,
  ColumnType,
  IndexDefinition,
  RemoveForeignKeyOptions,
  TableDefinitionOf,
} from "./abstract/schema-definitions.js";
import type { CommentOrChanges } from "./abstract/schema-statements.js";
import {
  TableDefinition as MysqlTableDefinition,
  Table as MysqlTable,
} from "./mysql/schema-definitions.js";
import {
  dataSourceSql as mysqlDataSourceSql,
  extractForeignKeyAction as mysqlExtractForeignKeyAction,
  isRowFormatDynamicByDefault,
  newColumnFromField,
  quotedScope,
  tableAliasLength as mysqlTableAliasLength,
  SchemaStatements,
} from "./mysql/schema-statements.js";
import {
  classAttribute,
  compactBlank,
  extractOptionsBang,
  include,
  isPlainObject,
  isPresent,
  parameterize,
  presence,
} from "@blazetrails/activesupport";
import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import type { Column as MysqlColumn } from "./mysql/column.js";
import { TypeMap } from "../type/type-map.js";
import {
  IntegerType,
  FloatType,
  BooleanType,
  BinaryType,
  BinaryData,
  ArgumentError,
} from "@blazetrails/activemodel";
import { UnsignedInteger } from "../type/unsigned-integer.js";
import { Text as TextType } from "../type/text.js";
import { type NativeDatabaseTypes } from "./abstract/native-database-types.js";
import { databaseCli } from "../active-record.js";
import { dbWarningsAction } from "../active-record.js";

const ER_NO_DB_ERROR = 1046;
const ER_DUP_ENTRY = 1062;
const ER_CANNOT_ADD_FOREIGN = 1215;
const ER_CANNOT_CREATE_TABLE = 1005;
const ER_FK_INCOMPATIBLE_COLUMNS = 3780;
const ER_NOT_NULL_VIOLATION = 1048;
const ER_DO_NOT_HAVE_DEFAULT = 1364;
const ER_NO_REFERENCED_ROW = 1216;
const ER_ROW_IS_REFERENCED = 1217;
const ER_ROW_IS_REFERENCED_2 = 1451;
const ER_NO_REFERENCED_ROW_2 = 1452;
const ER_DATA_TOO_LONG = 1406;
const ER_OUT_OF_RANGE = 1264;
const ER_LOCK_DEADLOCK = 1213;
const ER_LOCK_WAIT_TIMEOUT = 1205;
const ER_QUERY_INTERRUPTED = 1317;
const ER_QUERY_TIMEOUT = 3024;
const ER_FILSORT_ABORT = 1028;
const ER_DB_CREATE_EXISTS = 1007;
const ER_SERVER_SHUTDOWN = 1053;
const ER_CONNECTION_KILLED = 1927;
const CR_SERVER_GONE_ERROR = 2006;
const CR_SERVER_LOST = 2013;
const ER_CHECK_CONSTRAINT_VIOLATED = 3819;
const ER_CONSTRAINT_FAILED = 4025;
const ER_CLIENT_INTERACTION_TIMEOUT = 4031;

type CreateTableArgs = Parameters<SchemaStatements["createTable"]>;
type CreateTableOptions = Extract<CreateTableArgs[1], { options?: string }>;

// eslint-disable-next-line no-control-regex
const MYSQL_ESCAPE_RE = /[\\'"\x00\n\r\x1a]/g;
const MYSQL_ESCAPE_MAP: Record<string, string> = {
  "\\": "\\\\",
  "'": "\\'",
  '"': '\\"',
  "\0": "\\0",
  "\n": "\\n",
  "\r": "\\r",
  "\x1a": "\\Z",
};

export abstract class AbstractMysqlAdapter extends AbstractAdapter {
  protected abstract isTextType(type: string): boolean;

  protected abstract fullVersion(): string | null | undefined;

  protected abstract getFullVersion(): Promise<string | null>;

  declare static emulateBooleans: boolean;
  declare static isEmulateBooleans: boolean;
  declare emulateBooleans: boolean;

  static {
    classAttribute.call(this, "emulateBooleans", { default: true });
  }

  declare static cliArgMap: Readonly<Record<string, string>>;

  static {
    classAttribute.call(this, "cliArgMap", {
      instanceAccessor: false,
      default: Object.freeze({
        host: "--host",
        port: "--port",
        socket: "--socket",
        username: "--user",
        password: "--password",
        encoding: "--default-character-set",
        sslca: "--ssl-ca",
        sslcert: "--ssl-cert",
        sslcapath: "--ssl-capath",
        sslcipher: "--ssl-cipher",
        sslkey: "--ssl-key",
        sslMode: "--ssl-mode",
      }),
    });
  }

  static cliArgs(config: Record<string, unknown>): string[] {
    return Object.entries(this.cliArgMap).flatMap(([opt, arg]) =>
      rtest(config[opt]) ? [`${arg}=${String(config[opt])}`] : [],
    );
  }

  static dbconsole(config: DatabaseConfig, options: Record<string, unknown> = {}): never {
    const mysqlConfig = (config as unknown as { configurationHash: DatabaseConfigOptions })
      .configurationHash;

    const args = this.cliArgs(except(mysqlConfig as Record<string, unknown>, "password"));

    if (rtest(mysqlConfig.password) && options.includePassword) {
      args.push(`--password=${String(mysqlConfig.password)}`);
    } else if (rtest(mysqlConfig.password) && !isEmpty(toS(mysqlConfig.password))) {
      args.push("-p");
    }

    args.push(config.database as string);

    return this.findCmdAndExec(databaseCli()["mysql"], ...args);
  }

  static nativeDatabaseTypes(): NativeDatabaseTypes {
    return AbstractMysqlAdapter.NATIVE_DATABASE_TYPES;
  }

  override async getDatabaseVersion(): Promise<Version> {
    const fullVersionString = await this.getFullVersion();
    const versionString = this.versionString(fullVersionString);
    return new Version(versionString, fullVersionString);
  }

  isMariadb(): boolean {
    return /mariadb/i.test(this.fullVersion() ?? "");
  }

  supportsBulkAlter(): boolean {
    return true;
  }

  async supportsIndexSortOrder(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb()) return databaseVersion.compare("10.8.1") >= 0;
    return databaseVersion.compare("8.0.1") >= 0;
  }

  async supportsExpressionIndex(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    return !this.isMariadb() && databaseVersion.compare("8.0.13") >= 0;
  }

  supportsTransactionIsolation(): boolean {
    return true;
  }

  async supportsRestartDbTransaction(): Promise<boolean> {
    return true;
  }

  supportsExplain(): boolean {
    return true;
  }

  supportsIndexesInCreate(): boolean {
    return true;
  }

  supportsForeignKeys(): boolean {
    return true;
  }

  async supportsCheckConstraints(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb()) {
      return (
        databaseVersion.compare("10.3.10") >= 0 ||
        (databaseVersion.compare("10.3") < 0 && databaseVersion.compare("10.2.22") >= 0)
      );
    }
    return databaseVersion.compare("8.0.16") >= 0;
  }

  supportsViews(): boolean {
    return true;
  }

  supportsDatetimeWithPrecision(): boolean {
    return true;
  }

  async supportsVirtualColumns(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    return this.isMariadb() || databaseVersion.compare("5.7.5") >= 0;
  }

  async supportsOptimizerHints(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    return !this.isMariadb() && databaseVersion.compare("5.7.7") >= 0;
  }

  async supportsCommonTableExpressions(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb()) return databaseVersion.compare("10.2.1") >= 0;
    return databaseVersion.compare("8.0.1") >= 0;
  }

  supportsAdvisoryLocks(): boolean {
    return true;
  }

  async supportsInsertOnDuplicateSkip(): Promise<boolean> {
    return true;
  }

  async supportsInsertOnDuplicateUpdate(): Promise<boolean> {
    return true;
  }

  supportsInsertReturning(): boolean {
    return this.isMariadb() && (this.databaseVersion as Version).compare("10.5.0") >= 0;
  }

  override isReturnValueAfterInsert(column: Column): boolean {
    return this.supportsInsertReturning()
      ? column.isAutoPopulated()
      : (column as MysqlColumn).isAutoIncrement();
  }

  supportsDisablingIndexes(): boolean {
    if (this.isMariadb()) {
      return (this.databaseVersion as Version).compare("10.6.0") >= 0;
    } else {
      return (this.databaseVersion as Version).compare("8.0.0") >= 0;
    }
  }

  override async createOrFindByLock(): Promise<string> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb() || databaseVersion.compare("8.0.1") < 0) {
      return "LOCK IN SHARE MODE";
    } else {
      return "FOR SHARE";
    }
  }

  override async getAdvisoryLock(
    lockName: number | bigint | string,
    timeout = 0,
  ): Promise<boolean> {
    return (
      (await this.queryValue(`SELECT GET_LOCK(${this.quote(String(lockName))}, ${timeout})`)) === 1
    );
  }

  override async releaseAdvisoryLock(lockName: number | bigint | string): Promise<boolean> {
    return (await this.queryValue(`SELECT RELEASE_LOCK(${this.quote(String(lockName))})`)) === 1;
  }

  indexAlgorithms(): Record<string, string> {
    return {
      default: "ALGORITHM = DEFAULT",
      copy: "ALGORITHM = COPY",
      inplace: "ALGORITHM = INPLACE",
      instant: "ALGORITHM = INSTANT",
    };
  }

  errorNumber(_exception: Error & { errno?: number }): number | null {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_adapters/abstract_mysql_adapter.rb:206
    throw new NotImplementedError();
  }

  async disableReferentialIntegrity<T>(fn: () => Promise<T>): Promise<T> {
    const old = await this.queryValue("SELECT @@FOREIGN_KEY_CHECKS");
    try {
      await this.update("SET FOREIGN_KEY_CHECKS = 0");
      return await fn();
    } finally {
      if (await this.active()) await this.update(`SET FOREIGN_KEY_CHECKS = ${old}`);
    }
  }

  async beginDbTransaction(): Promise<unknown> {
    return this.internalExecute("BEGIN", "TRANSACTION", [], {
      allowRetry: true,
      materializeTransactions: false,
    });
  }

  async beginIsolatedDbTransaction(isolation: string): Promise<unknown> {
    if (this.isMultiStatementsEnabled()) {
      return this.executeBatch(
        [
          `SET TRANSACTION ISOLATION LEVEL ${fetch<string>(transactionIsolationLevels(), isolation)}`,
          "BEGIN",
        ],
        "TRANSACTION",
        { allowRetry: true, materializeTransactions: false },
      );
    } else {
      return this.withRawConnection(
        { allowRetry: true, materializeTransactions: false },
        async () => {
          await this.internalExecute(
            `SET TRANSACTION ISOLATION LEVEL ${fetch<string>(transactionIsolationLevels(), isolation)}`,
            "TRANSACTION",
            [],
            { allowRetry: false, materializeTransactions: false },
          );
          return this.internalExecute("BEGIN", "TRANSACTION", [], {
            allowRetry: false,
            materializeTransactions: false,
          });
        },
      );
    }
  }

  static readonly NATIVE_DATABASE_TYPES: NativeDatabaseTypes = {
    primary_key: "bigint auto_increment PRIMARY KEY",
    string: { name: "varchar", limit: 255 },
    text: { name: "text" },
    integer: { name: "int", limit: 4 },
    bigint: { name: "bigint" },
    float: { name: "float", limit: 24 },
    decimal: { name: "decimal" },
    datetime: { name: "datetime" },
    timestamp: { name: "timestamp" },
    time: { name: "time" },
    date: { name: "date" },
    binary: { name: "blob" },
    blob: { name: "blob" },
    boolean: { name: "boolean" },
    json: { name: "json" },
  };

  async commitDbTransaction(): Promise<unknown> {
    return this.internalExecute("COMMIT", "TRANSACTION", [], {
      allowRetry: false,
      materializeTransactions: true,
    });
  }

  async execRollbackDbTransaction(): Promise<unknown> {
    return this.internalExecute("ROLLBACK", "TRANSACTION", [], {
      allowRetry: false,
      materializeTransactions: true,
    });
  }

  async execRestartDbTransaction(): Promise<unknown> {
    return this.internalExecute("ROLLBACK AND CHAIN", "TRANSACTION", [], {
      allowRetry: false,
      materializeTransactions: true,
    });
  }

  emptyInsertStatementValue(_primaryKey?: string): string {
    return "VALUES ()";
  }

  async recreateDatabase(name: string, options: Record<string, unknown> = {}): Promise<unknown> {
    await this.dropDatabase(name);
    const sql = await this.createDatabase(name, options);
    await this.reconnectBang();
    return sql;
  }

  async createDatabase(name: string, options: Record<string, unknown> = {}): Promise<unknown> {
    if (options.collation) {
      return this.execute(
        `CREATE DATABASE ${this.quoteTableName(name)} DEFAULT COLLATE ${this.quoteTableName(String(options.collation))}`,
      );
    } else if (options.charset) {
      return this.execute(
        `CREATE DATABASE ${this.quoteTableName(name)} DEFAULT CHARACTER SET ${this.quoteTableName(String(options.charset))}`,
      );
    } else if (await isRowFormatDynamicByDefault.call(this)) {
      return this.execute(
        `CREATE DATABASE ${this.quoteTableName(name)} DEFAULT CHARACTER SET \`utf8mb4\``,
      );
    } else {
      throw new RuntimeError(
        "Configure a supported :charset and ensure innodb_large_prefix is enabled to support indexes on varchar(255) string columns.",
      );
    }
  }

  async dropDatabase(name: string): Promise<void> {
    await this.execute(`DROP DATABASE IF EXISTS ${this.quoteTableName(name)}`);
  }

  async currentDatabase(): Promise<string | null> {
    return (await this.queryValue("SELECT database()", "SCHEMA")) as string | null;
  }

  async charset(): Promise<string | null> {
    return (await this.showVariable("character_set_database")) as string | null;
  }

  async collation(): Promise<string | null> {
    return (await this.showVariable("collation_database")) as string | null;
  }

  async tableComment(tableName: string): Promise<string | null> {
    const scope = quotedScope.call(this, tableName);

    const value = (await this.queryValue(
      `SELECT table_comment
       FROM information_schema.tables
       WHERE table_schema = ${scope.schema}
         AND table_name = ${scope.name}`,
      "SCHEMA",
    )) as string | null | undefined;
    return presence(value) ?? null;
  }

  async changeTableComment(tableName: string, commentOrChanges: CommentOrChanges): Promise<void> {
    let comment = this.extractNewCommentValue(commentOrChanges);
    comment = comment == null ? "" : String(comment);
    await this.execute(
      `ALTER TABLE ${this.quoteTableName(tableName)} COMMENT ${this.quote(comment)}`,
    );
  }

  /** @openOptions options PERMANENT */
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
    await this.execute(
      `RENAME TABLE ${this.quoteTableName(tableName)} TO ${this.quoteTableName(newName)}`,
    );
    await this.renameTableIndexes(tableName, newName, options);
  }

  override async dropTable(
    ...args:
      | string[]
      | [
          ...string[],
          { ifExists?: boolean; force?: boolean | "cascade"; temporary?: boolean } | undefined,
        ]
      | [...string[], ((t: MysqlTableDefinition) => void) | undefined]
      | [
          ...string[],
          { ifExists?: boolean; force?: boolean | "cascade"; temporary?: boolean } | undefined,
          ((t: MysqlTableDefinition) => void) | undefined,
        ]
  ): Promise<unknown> {
    const tableNames = args.filter(
      (arg, index) => index < args.length - 2 || (arg !== undefined && typeof arg !== "function"),
    ) as string[];
    const options = extractOptionsBang(tableNames) as {
      ifExists?: boolean;
      force?: boolean | "cascade";
      temporary?: boolean;
    };
    for (const tableName of tableNames) {
      await this.schemaCache.clearDataSourceCacheBang(toS(tableName));
    }
    return this.execute(
      `DROP${options.temporary ? " TEMPORARY" : ""} TABLE${options.ifExists ? " IF EXISTS" : ""} ${tableNames.map((tableName) => this.quoteTableName(tableName)).join(", ")}${options.force === "cascade" ? " CASCADE" : ""}`,
    );
  }

  async renameIndex(tableName: string, oldName: string, newName: string): Promise<void> {
    if (await this.supportsRenameIndex()) {
      this.validateIndexLengthBang(tableName, newName);

      await this.execute(
        `ALTER TABLE ${this.quoteTableName(tableName)} RENAME INDEX ` +
          `${this.quoteTableName(oldName)} TO ${this.quoteTableName(newName)}`,
      );
    } else {
      await super.renameIndex(tableName, oldName, newName);
    }
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async changeColumnDefault(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    const quotedTableName = this.quoteTableName(tableName);
    const fragment = await this.changeColumnDefaultForAlter(
      tableName,
      columnName,
      defaultOrChanges,
    );
    await this.execute(`ALTER TABLE ${quotedTableName} ${fragment}`);
  }

  async buildChangeColumnDefaultDefinition(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<ChangeColumnDefaultDefinition | undefined> {
    const column = await this.columnFor(tableName, columnName);
    if (!column) return;

    const default_ = this.extractNewDefaultValue(defaultOrChanges);
    return new ChangeColumnDefaultDefinition(column, default_);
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
    if (!null_ && default_ != null) {
      await this.execute(
        `UPDATE ${this.quoteTableName(tableName)} SET ${this.quoteColumnName(columnName)}=${this.quote(default_)} WHERE ${this.quoteColumnName(columnName)} IS NULL`,
      );
    }
    await this.changeColumn(tableName, columnName, null, { null: null_ });
  }

  async changeColumnComment(
    tableName: string,
    columnName: string,
    commentOrChanges: CommentOrChanges,
  ): Promise<void> {
    const comment = this.extractNewCommentValue(commentOrChanges);
    await this.changeColumn(tableName, columnName, null, { comment });
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType | null,
    options: ColumnOptions = {},
  ): Promise<void> {
    if (arguments.length > 4 || !isPlainObject(options)) {
      // eslint-disable-next-line prefer-rest-params
      checkArity(rbScanArgs([...arguments])[0].length, 3, 3);
    }
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    const sql = `ALTER TABLE ${this.quoteTableName(tableName)} ${await this.changeColumnForAlter(tableName, columnName, type, options)}`;
    await this.execute(sql);
  }

  async buildChangeColumnDefinition(
    tableName: string,
    columnName: string,
    type: ColumnType | null,
    options: ColumnOptions = {},
  ): Promise<ChangeColumnDefinition> {
    const column = await this.columnFor(tableName, columnName);
    type ??= column.sqlType ?? "";

    options = { ...options };

    if (!Object.hasOwn(options, "default")) {
      options["default"] = column.defaultFunction ? () => column.defaultFunction : column.default;
    }
    if (!Object.hasOwn(options, "null")) {
      options["null"] = column.null;
    }
    if (!Object.hasOwn(options, "comment")) {
      options["comment"] = column.comment ?? undefined;
    }

    if (options["collation"] === "no_collation") {
      delete options["collation"];
    } else if (this.isTextType(type)) {
      options["collation"] ??= column.collation ?? undefined;
    }

    if (!Object.hasOwn(options, "autoIncrement")) {
      options["autoIncrement"] = (column as MysqlColumn).isAutoIncrement();
    }

    const td = this.createTableDefinition(tableName);
    const cd = td.newColumnDefinition(column.name, type, options);
    return new ChangeColumnDefinition(cd, column.name);
  }

  /** @inventedArm clearDataSourceCacheBang — PERMANENT */
  async renameColumn(tableName: string, columnName: string, newColumnName: string): Promise<void> {
    await this.schemaCache.clearDataSourceCacheBang(tableName);
    const quotedTableName = this.quoteTableName(tableName);
    const fragment = await this.renameColumnForAlter(tableName, columnName, newColumnName);
    await this.execute(`ALTER TABLE ${quotedTableName} ${fragment}`);
    await this.renameColumnIndexes(tableName, columnName, newColumnName);
  }

  async addIndex(
    tableName: string,
    columnName: string | string[],
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    const createIndex = await this.buildCreateIndexDefinition(tableName, columnName, options);
    if (!createIndex) return;
    return this.execute(await this.schemaCreation.accept(createIndex));
  }

  async buildCreateIndexDefinition(
    tableName: string,
    columnName: string | string[],
    options: Record<string, unknown> = {},
  ): Promise<CreateIndexDefinition | undefined> {
    const [index, algorithm, ifNotExists] = await this.addIndexOptions(
      tableName,
      columnName,
      options,
    );
    if (ifNotExists && (await this.indexExists(tableName, columnName, { name: index.name }))) {
      return undefined;
    }
    return new CreateIndexDefinition(index, algorithm);
  }

  async enableIndex(tableName: string, indexName: string): Promise<unknown> {
    if (!this.supportsDisablingIndexes())
      // @nie disposition=port-real rails=activerecord/lib/active_record/connection_adapters/abstract_mysql_adapter.rb:498
      throw new NotImplementedError();

    const query = `ALTER TABLE ${this.quoteTableName(tableName)} ALTER INDEX ${this.quoteColumnName(indexName)} ${this.isMariadb() ? "NOT IGNORED" : "VISIBLE"}\n`;
    return this.execute(query);
  }

  async disableIndex(tableName: string, indexName: string): Promise<unknown> {
    if (!this.supportsDisablingIndexes())
      // @nie disposition=port-real rails=activerecord/lib/active_record/connection_adapters/abstract_mysql_adapter.rb:507
      throw new NotImplementedError();

    const query = `ALTER TABLE ${this.quoteTableName(tableName)} ALTER INDEX ${this.quoteColumnName(indexName)} ${this.isMariadb() ? "IGNORED" : "INVISIBLE"}\n`;
    return this.execute(query);
  }

  addSqlCommentBang(sql: string, comment: string): string {
    if (comment) return `${sql} COMMENT ${this.quote(comment)}`;
    return sql;
  }

  async foreignKeys(tableName: string): Promise<ForeignKeyDefinition[]> {
    if (!isPresent(tableName)) throw new ArgumentError();

    const scope = quotedScope.call(this, tableName);

    const fkInfo = await this.internalExecQuery(
      `SELECT fk.referenced_table_name AS 'to_table',
       fk.referenced_column_name AS 'primary_key',
       fk.column_name AS 'column',
       fk.constraint_name AS 'name',
       fk.ordinal_position AS 'position',
       rc.update_rule AS 'on_update',
       rc.delete_rule AS 'on_delete'
FROM information_schema.referential_constraints rc
JOIN information_schema.key_column_usage fk
USING (constraint_schema, constraint_name)
WHERE fk.referenced_column_name IS NOT NULL
  AND fk.table_schema = ${scope.schema}
  AND fk.table_name = ${scope.name}
  AND rc.constraint_schema = ${scope.schema}
  AND rc.table_name = ${scope.name}
`,
      "SCHEMA",
    );

    const groupedFk: Record<string, unknown>[][] = groupBy(
      fkInfo.toArray(),
      (row) => row["name"],
    ).values();
    for (const group of groupedFk) sortByBang(group, (row) => row["position"]);
    return groupedFk.map((group) => {
      const row = group[0];
      const options: Partial<AddForeignKeyOptions> = {
        name: row["name"] as string,
        onUpdate: this.extractForeignKeyAction(row["on_update"] as string),
        onDelete: this.extractForeignKeyAction(row["on_delete"] as string),
      };

      if (group.length === 1) {
        options.column = this.unquoteIdentifier(row["column"] as string) as string;
        options.primaryKey = row["primary_key"] as string;
      } else {
        options.column = group.map(
          (row) => this.unquoteIdentifier(row["column"] as string) as string,
        );
        options.primaryKey = group.map((row) => row["primary_key"] as string);
      }

      return new ForeignKeyDefinition(
        tableName,
        this.unquoteIdentifier(row["to_table"] as string) as string,
        options,
      );
    });
  }

  async checkConstraints(tableName: string): Promise<CheckConstraintDefinition[]> {
    if (!(await this.supportsCheckConstraints())) {
      // @nie disposition=port-real rails=activerecord/lib/active_record/connection_adapters/abstract_mysql_adapter.rb:545
      throw new NotImplementedError();
    }
    const scope = quotedScope.call(this, tableName);

    let sql = `SELECT cc.constraint_name AS 'name',
        cc.check_clause AS 'expression'
      FROM information_schema.check_constraints cc
      JOIN information_schema.table_constraints tc
      USING (constraint_schema, constraint_name)
      WHERE tc.table_schema = ${scope.schema}
        AND tc.table_name = ${scope.name}
        AND cc.constraint_schema = ${scope.schema}`;
    if (this.isMariadb()) sql += ` AND cc.table_name = ${scope.name}`;

    const chkInfo = await this.internalExecQuery(sql, "SCHEMA");

    return Promise.all(
      chkInfo.toArray().map(async (row) => {
        const options = { name: row["name"] as string };
        let expression = row["expression"] as string;
        if (expression.startsWith("(") && expression.endsWith(")")) {
          expression = expression.slice(1, -1);
        }
        expression = this.stripWhitespaceCharacters(expression);
        if (!this.isMariadb()) {
          expression = expression.replace(/\\'/g, "'");
        }
        return new CheckConstraintDefinition(tableName, expression, options);
      }),
    );
  }

  async tableOptions(tableName: string): Promise<Record<string, string | null> | null> {
    const createTableInfo = (await this.createTableInfo(tableName))!;

    let rawTableOptions = createTableInfo
      .replace(/^.*\n\) ?/s, "")
      .replace(/\n\/\*!.*\*\/\n$/s, "")
      .trim();

    if (rawTableOptions === "") return null;

    const tableOptions: Record<string, string | null> = {};

    const match = / DEFAULT CHARSET=(?<charset>\w+)(?: COLLATE=(?<collation>\w+))?/.exec(
      rawTableOptions,
    );
    if (match) {
      rawTableOptions =
        rawTableOptions.slice(0, match.index) +
        rawTableOptions.slice(match.index + match[0].length);
      tableOptions.charset = match.groups!.charset;
      if (match.groups!.collation) tableOptions.collation = match.groups!.collation;
    }

    rawTableOptions = rawTableOptions.replace(/(ENGINE=\w+)(?: AUTO_INCREMENT=\d+)/, "$1");

    if (/ COMMENT='.+'/.test(rawTableOptions)) {
      rawTableOptions = rawTableOptions.replace(/ COMMENT='.+'/, "");
      tableOptions.comment = await this.tableComment(tableName);
    }

    if (rawTableOptions !== "ENGINE=InnoDB") tableOptions.options = rawTableOptions;
    return tableOptions;
  }

  async showVariable(name: string): Promise<unknown> {
    try {
      return await this.queryValue(`SELECT @@${name}`, "SCHEMA", {
        materializeTransactions: false,
        allowRetry: true,
      });
    } catch (e) {
      if (e instanceof StatementInvalid) return null;
      throw e;
    }
  }

  async primaryKeys(tableName: string): Promise<string[]> {
    if (!isPresent(tableName)) throw new ArgumentError();

    const scope = quotedScope.call(this, tableName);

    return (await this.queryValues(
      `SELECT column_name
       FROM information_schema.statistics
       WHERE index_name = 'PRIMARY'
         AND table_schema = ${scope.schema}
         AND table_name = ${scope.name}
       ORDER BY seq_in_index`,
      "SCHEMA",
    )) as string[];
  }

  override async caseSensitiveComparison(
    attribute: Arel.Attribute,
    value: unknown,
  ): Promise<Nodes.Node> {
    const column = (await this.columnForAttribute(attribute)) as MysqlColumn | undefined;
    if (column?.collation && !column.isCaseSensitive()) {
      return attribute.eq(new Nodes.Bin(value));
    }
    return super.caseSensitiveComparison(attribute, value);
  }

  /** @internal */
  override canPerformCaseInsensitiveComparisonFor(column: MysqlColumn): boolean {
    return column.isCaseSensitive();
  }

  columnsForDistinct(columns: string, orders: (string | ArelNode)[]): string {
    const visitor = this.arelVisitor();
    const orderColumns = compactBlank(
      compactBlank(orders).map((s) => {
        if (typeof s !== "string") s = visitor.compile(s);
        return s.replace(/\s+(?:ASC|DESC)\b/gi, "");
      }),
    ).map((column, i) => `${column} AS alias_${i}`);

    return [...orderColumns, super.columnsForDistinct(columns, orders as string[])].join(", ");
  }

  isStrictMode(): boolean | unknown {
    return (this.constructor as typeof AbstractMysqlAdapter).typeCastConfigToBoolean(
      fetch(this._config, "strict", true),
    );
  }

  override defaultIndexType(index: IndexDefinition): boolean {
    return index.using === "btree" || super.defaultIndexType(index);
  }

  override async buildInsertSql(insert: InsertBuilder): Promise<string> {
    const noOpColumn =
      first(insert.keys) != null ? this.quoteColumnName(first(insert.keys)!) : undefined;

    let sql: string;
    if (await this.supportsInsertRawAliasSyntax()) {
      const quotedTableName = insert.model.quotedTableName();
      const valuesAlias = this.quoteTableName(`${parameterize(insert.model.tableName!)}_values`);
      sql = `INSERT ${insert.into()} ${await insert.valuesList()} AS ${valuesAlias}`;

      if (insert.skipDuplicates()) {
        if (noOpColumn) {
          sql += ` ON DUPLICATE KEY UPDATE ${noOpColumn}=${quotedTableName}.${noOpColumn}`;
        }
      } else if (insert.updateDuplicates()) {
        const raw = insert.rawUpdateSql();
        if (raw) {
          sql = `INSERT ${insert.into()} ${await insert.valuesList()} ON DUPLICATE KEY UPDATE ${raw.toString()}`;
        } else {
          sql += " ON DUPLICATE KEY UPDATE ";
          sql += insert.touchModelTimestampsUnless(
            (column) => `${quotedTableName}.${column}<=>${valuesAlias}.${column}`,
          );
          sql += insert
            .updatableColumns()
            .map((column) => `${column}=${valuesAlias}.${column}`)
            .join(",");
        }
      }
    } else {
      sql = `INSERT ${insert.into()} ${await insert.valuesList()}`;

      if (insert.skipDuplicates()) {
        if (noOpColumn) {
          sql += ` ON DUPLICATE KEY UPDATE ${noOpColumn}=${noOpColumn}`;
        }
      } else if (insert.updateDuplicates()) {
        sql += " ON DUPLICATE KEY UPDATE ";
        const raw = insert.rawUpdateSql();
        if (raw) {
          sql += raw.toString();
        } else {
          sql += insert.touchModelTimestampsUnless((column) => `${column}<=>VALUES(${column})`);
          sql += insert
            .updatableColumns()
            .map((column) => `${column}=VALUES(${column})`)
            .join(",");
        }
      }
    }

    const returning = insert.returning();
    if (returning) sql += ` RETURNING ${returning}`;

    return sql;
  }

  override async checkVersion(): Promise<void> {
    if ((await this.databaseVersion).compare("5.6.4") < 0) {
      throw new DatabaseVersionError(
        `Your version of MySQL (${await this.databaseVersion}) is too old. Active Record supports MySQL >= 5.6.4.`,
      );
    }
  }

  /**
   * @missingRailsCall with_raw_connection — PERMANENT
   * @inventedArm if — PERMANENT
   */
  override quoteString(string: string): string {
    if (this._escapeState.noBackslashEscapes) {
      return string.replace(/'/g, "''");
    }
    return string.replace(MYSQL_ESCAPE_RE, (ch) => MYSQL_ESCAPE_MAP[ch] ?? ch);
  }

  static override extendedTypeMap(options: {
    defaultTimezone?: string;
    emulateBooleans: boolean;
  }): TypeMap {
    const m = super.extendedTypeMap(options);
    if (options.emulateBooleans) {
      m.registerType(/^tinyint\(1\)/i, new BooleanType());
    }
    return m;
  }

  /** @internal */
  static override initializeTypeMap(m: TypeMap): void {
    super.initializeTypeMap(m);

    m.registerType(/tinytext/i, undefined, () => new TextType({ limit: 2 ** 8 - 1 }));
    m.registerType(/tinyblob/i, undefined, () => new BinaryType({ limit: 2 ** 8 - 1 }));
    m.registerType(/text/i, undefined, () => new TextType({ limit: 2 ** 16 - 1 }));
    m.registerType(/blob/i, undefined, () => new BinaryType({ limit: 2 ** 16 - 1 }));
    m.registerType(/mediumtext/i, undefined, () => new TextType({ limit: 2 ** 24 - 1 }));
    m.registerType(/mediumblob/i, undefined, () => new BinaryType({ limit: 2 ** 24 - 1 }));
    m.registerType(/longtext/i, undefined, () => new TextType({ limit: 2 ** 32 - 1 }));
    m.registerType(/longblob/i, undefined, () => new BinaryType({ limit: 2 ** 32 - 1 }));
    m.registerType(/^float/i, undefined, () => new FloatType({ limit: 24 }));
    m.registerType(/^double/i, undefined, () => new FloatType({ limit: 53 }));
    this.registerIntegerType(m, /^bigint/i, { limit: 8 });
    this.registerIntegerType(m, /^int/i, { limit: 4 });
    this.registerIntegerType(m, /^mediumint/i, { limit: 3 });
    this.registerIntegerType(m, /^smallint/i, { limit: 2 });
    this.registerIntegerType(m, /^tinyint/i, { limit: 1 });
    m.aliasType(/year/i, "integer");
    m.aliasType(/bit/i, "binary");
  }

  /** @internal */
  declare newColumnFromField: typeof newColumnFromField;

  declare explain: typeof mysqlExplain;

  /** @internal */
  declare extractForeignKeyAction: typeof mysqlExtractForeignKeyAction;

  /** @internal */
  protected static registerIntegerType(
    mapping: TypeMap,
    key: RegExp | string,
    { limit }: { limit: number },
  ): void {
    mapping.registerType(key, undefined, (sqlType: string) => {
      if (/\bunsigned\b/.test(sqlType)) {
        return new UnsignedInteger({ limit });
      } else {
        return new IntegerType({ limit });
      }
    });
  }

  /** @internal */
  static override extractPrecision(sqlType: string): number | undefined {
    const precision = super.extractPrecision(sqlType);
    if (/^(?:date)?time(?:stamp)?\b/i.test(sqlType)) return precision ?? 0;
    return precision;
  }

  /** @internal */
  protected stripWhitespaceCharacters(expression: string): string {
    return expression.replace(/\\\\n/g, "").replace(/x0A/g, "").replace(/\s+/g, " ").trim();
  }

  /** @internal */
  override extendedTypeMapKey(): { defaultTimezone?: string; emulateBooleans: boolean } | null {
    if (this._defaultTimezone != null) {
      return { defaultTimezone: this._defaultTimezone, emulateBooleans: this.emulateBooleans };
    }
    if (this.emulateBooleans) return { emulateBooleans: true };
    return null;
  }

  /** @internal */
  async handleWarnings(_initialResult: unknown, sql: string): Promise<void> {
    const rawConnection = this._rawConnection as WarningsConnection;
    if (dbWarningsAction() == null || rawConnection.warningCount === 0) return;

    const warningCount = rawConnection.warningCount;

    let result = (await rawConnection.query("SHOW WARNINGS"))!.toA() as [
      string | null,
      number | string | null,
      string,
    ][];
    if (result.length === 0) {
      result = [
        [
          "Warning",
          null,
          `Query had warning_count=${warningCount} but \`SHOW WARNINGS\` did not return the warnings. Check MySQL logs or database configuration.`,
        ],
      ];
    }
    for (const [level, code, message] of result) {
      const warning = new SQLWarning(
        message,
        code == null ? null : String(code),
        level,
        sql,
        this.pool,
      );
      if (this.isWarningIgnored(warning as unknown as { level?: string; message: string }))
        continue;

      dbWarningsAction()!.call(this, warning);
    }
  }

  /** @internal */
  override isWarningIgnored(warning: {
    level?: string;
    message: string;
    [k: string]: unknown;
  }): boolean {
    return warning.level === "Note" || super.isWarningIgnored(warning);
  }

  /** @internal */
  translateException(
    exception: unknown,
    { message, sql, binds }: { message: string; sql: string; binds: unknown[] },
  ): unknown {
    switch (this.errorNumber(exception as Error & { errno?: number })) {
      case null:
        if (/MySQL client is not connected/i.test((exception as Error).message)) {
          return new ConnectionNotEstablished(exception as Error, { connectionPool: this.pool });
        } else {
          return super.translateException(exception, { message, sql, binds });
        }
      case ER_CONNECTION_KILLED:
      case ER_SERVER_SHUTDOWN:
      case CR_SERVER_GONE_ERROR:
      case CR_SERVER_LOST:
      case ER_CLIENT_INTERACTION_TIMEOUT:
      case ER_NO_DB_ERROR:
        return new ConnectionFailed(message, { sql, binds, connectionPool: this.pool });
      case ER_DB_CREATE_EXISTS:
        return new DatabaseAlreadyExists(message, { sql, binds, connectionPool: this.pool });
      case ER_DUP_ENTRY:
        return new RecordNotUnique(message, { sql, binds, connectionPool: this.pool });
      case ER_NO_REFERENCED_ROW:
      case ER_ROW_IS_REFERENCED:
      case ER_ROW_IS_REFERENCED_2:
      case ER_NO_REFERENCED_ROW_2:
        return new InvalidForeignKey(message, { sql, binds, connectionPool: this.pool });
      case ER_CANNOT_ADD_FOREIGN:
      case ER_FK_INCOMPATIBLE_COLUMNS:
        return this.mismatchedForeignKey(message, { sql, binds, connectionPool: this.pool });
      case ER_CANNOT_CREATE_TABLE:
        if (message.includes("errno: 150")) {
          return this.mismatchedForeignKey(message, { sql, binds, connectionPool: this.pool });
        } else {
          return super.translateException(exception, { message, sql, binds });
        }
      case ER_DATA_TOO_LONG:
        return new ValueTooLong(message, { sql, binds, connectionPool: this.pool });
      case ER_OUT_OF_RANGE:
        return new ARRangeError(message, { sql, binds, connectionPool: this.pool });
      case ER_NOT_NULL_VIOLATION:
      case ER_DO_NOT_HAVE_DEFAULT:
        return new NotNullViolation(message, { sql, binds, connectionPool: this.pool });
      case ER_CHECK_CONSTRAINT_VIOLATED:
      case ER_CONSTRAINT_FAILED:
        return new CheckViolation(message, { sql, binds, connectionPool: this.pool });
      case ER_LOCK_DEADLOCK:
        return new Deadlocked(message, { sql, binds, connectionPool: this.pool });
      case ER_LOCK_WAIT_TIMEOUT:
        return new LockWaitTimeout(message, { sql, binds, connectionPool: this.pool });
      case ER_QUERY_TIMEOUT:
      case ER_FILSORT_ABORT:
        return new StatementTimeout(message, { sql, binds, connectionPool: this.pool });
      case ER_QUERY_INTERRUPTED:
        return new QueryCanceled(message, { sql, binds, connectionPool: this.pool });
      default:
        return super.translateException(exception, { message, sql, binds });
    }
  }

  /** @internal */
  async changeColumnForAlter(
    tableName: string,
    columnName: string,
    type: ColumnType | null,
    options: ColumnOptions = {},
  ): Promise<string> {
    const cd = await this.buildChangeColumnDefinition(tableName, columnName, type, options);
    return this.schemaCreation.accept(cd);
  }

  /** @internal */
  async renameColumnForAlter(
    tableName: string,
    columnName: string,
    newColumnName: string,
  ): Promise<string> {
    if (await this.supportsRenameColumn()) {
      return this.renameColumnSql(tableName, columnName, newColumnName);
    }
    const column = (await this.columnFor(tableName, columnName)) as MysqlColumn;
    const options: ColumnOptions = {
      default: column.default,
      null: column.null,
      autoIncrement: column.isAutoIncrement(),
      comment: column.comment ?? undefined,
    };

    const currentType = (
      await this.internalExecQuery(
        `SHOW COLUMNS FROM ${this.quoteTableName(tableName)} LIKE ${this.quote(columnName)}`,
        "SCHEMA",
      )
    ).first()!["Type"] as ColumnType;
    const td = this.createTableDefinition(tableName);
    const cd = td.newColumnDefinition(newColumnName, currentType, options);
    return this.schemaCreation.accept(new ChangeColumnDefinition(cd, column.name));
  }

  /** @internal */
  async addIndexForAlter(
    tableName: string,
    columnName: string | string[],
    options: Record<string, unknown> = {},
  ): Promise<string> {
    const [index, algorithm] = await this.addIndexOptions(tableName, columnName, options);

    return `ADD ${await this.schemaCreation.accept(index)}${algorithm ? `, ${algorithm}` : ""}`;
  }

  /** @internal */
  async removeIndexForAlter(
    tableName: string,
    columnName?: string | string[] | null,
    options: RemoveIndexOptions = {},
  ): Promise<string> {
    const indexName = await this.indexNameForRemove(tableName, columnName, options);
    return `DROP INDEX ${this.quoteColumnName(indexName)}`;
  }

  /** @internal */
  async supportsInsertRawAliasSyntax(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    return !this.isMariadb() && databaseVersion.compare("8.0.19") >= 0;
  }

  /** @internal */
  async supportsRenameIndex(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb()) return databaseVersion.compare("10.5.2") >= 0;
    return databaseVersion.compare("5.7.6") >= 0;
  }

  /** @internal */
  async supportsRenameColumn(): Promise<boolean> {
    const databaseVersion = await this.databaseVersion;
    if (this.isMariadb()) return databaseVersion.compare("10.5.2") >= 0;
    return databaseVersion.compare("8.0.3") >= 0;
  }

  protected _escapeState: EscapeState = { noBackslashEscapes: false };

  /** @internal */
  override async configureConnection(): Promise<void> {
    await super.configureConnection();
    const variables: Record<string, unknown> = {
      ...(fetch(this._config, "variables", {}) as Record<string, unknown>),
    };

    let waitTimeout = (this.constructor as typeof AbstractMysqlAdapter).typeCastConfigToInteger(
      this._config.waitTimeout,
    );
    if (!Number.isInteger(waitTimeout)) waitTimeout = 2147483;
    variables["wait_timeout"] = waitTimeout;

    const defaults = new Set<unknown>([":default"]);

    let sqlMode: unknown = variables["sql_mode"];
    delete variables["sql_mode"];
    if (sqlMode != null && sqlMode !== false) {
      sqlMode = this.quote(sqlMode);
    } else if (!defaults.has(this.isStrictMode())) {
      if (rtest(this.isStrictMode())) {
        sqlMode = "CONCAT(@@sql_mode, ',STRICT_ALL_TABLES')";
      } else {
        sqlMode = "REPLACE(@@sql_mode, 'STRICT_TRANS_TABLES', '')";
        sqlMode = `REPLACE(${sqlMode}, 'STRICT_ALL_TABLES', '')`;
        sqlMode = `REPLACE(${sqlMode}, 'TRADITIONAL', '')`;
      }
      sqlMode = `CONCAT(${sqlMode}, ',NO_AUTO_VALUE_ON_ZERO')`;
    }
    const sqlModeAssignment =
      sqlMode != null && sqlMode !== false ? `@@SESSION.sql_mode = ${sqlMode}, ` : "";

    let encoding = "";
    if (rtest(this._config.encoding)) {
      encoding = `NAMES ${this._config.encoding}`;
      if (rtest(this._config.collation)) encoding += ` COLLATE ${this._config.collation}`;
      encoding += ", ";
    }

    const variableAssignments = Object.entries(variables)
      .flatMap(([k, v]) => {
        if (defaults.has(v)) {
          return [`@@SESSION.${k} = DEFAULT`];
        } else if (v != null) {
          return [`@@SESSION.${k} = ${this.quote(v)}`];
        }
        return [];
      })
      .join(", ");

    await this.rawExecute(`SET ${encoding} ${sqlModeAssignment} ${variableAssignments}`, "SCHEMA");
  }

  /** @internal */
  async columnDefinitions(tableName: string): Promise<Record<string, unknown>[]> {
    const fields = (
      await this.internalExecQuery(
        `SHOW FULL FIELDS FROM ${this.quoteTableName(tableName)}`,
        "SCHEMA",
        [],
        { allowRetry: true },
      )
    ).toArray();

    if (this.isMariadb()) await this.updateFieldsForMariadb(tableName, fields);

    return fields;
  }

  /** @internal */
  async updateFieldsForMariadb(
    tableName: string,
    fields: Record<string, unknown>[],
  ): Promise<void> {
    const hasFunctionDefaultCandidate = fields.some((field) => {
      const default_ = field["Default"] as string | null;
      return (
        default_ != null && /[a-zA-Z_]\w*\(/.test(default_) && !/^CURRENT_TIMESTAMP/i.test(default_)
      );
    });

    if (hasFunctionDefaultCandidate) {
      const tableInfo = await this.createTableInfo(tableName);
      for (const field of fields) {
        const default_ = field["Default"] as string | null;
        if (!(default_ != null && /[a-zA-Z_]\w*\(/.test(default_))) continue;
        if (/^CURRENT_TIMESTAMP/i.test(default_)) continue;

        const fieldName = field["Field"] as string;
        const match = tableInfo?.match(new RegExp(`\`${fieldName}\` .+ DEFAULT ('|\\d+|[A-z]+)`));
        if (match && /^[A-z]/.test(match[1])) {
          field["Extra"] = "DEFAULT_GENERATED";
        }
      }
    }
  }

  /** @internal */
  async createTableInfo(tableName: string): Promise<string | null> {
    const result = await this.internalExecQuery(
      `SHOW CREATE TABLE ${this.quoteTableName(tableName)}`,
      "SCHEMA",
    );
    return (result.first()?.["Create Table"] as string | null | undefined) ?? null;
  }

  static override readonly EXTENDED_TYPE_MAPS: InstanceType<
    typeof Concurrent.Map<Record<string, unknown>, unknown>
  > = new Concurrent.Map();

  /** @internal */
  override arelVisitor(): Visitors.ToSql {
    return new Visitors.MySQL(this);
  }

  static readonly ER_NO_DB_ERROR = ER_NO_DB_ERROR;
  static readonly ER_DUP_ENTRY = ER_DUP_ENTRY;
  static readonly ER_CHECK_CONSTRAINT_VIOLATED = ER_CHECK_CONSTRAINT_VIOLATED;
  static readonly ER_CONSTRAINT_FAILED = ER_CONSTRAINT_FAILED;
  static readonly ER_NOT_NULL_VIOLATION = ER_NOT_NULL_VIOLATION;
  static readonly ER_DO_NOT_HAVE_DEFAULT = ER_DO_NOT_HAVE_DEFAULT;
  static readonly ER_NO_REFERENCED_ROW_2 = ER_NO_REFERENCED_ROW_2;
  static readonly ER_DATA_TOO_LONG = ER_DATA_TOO_LONG;
  static readonly ER_OUT_OF_RANGE = ER_OUT_OF_RANGE;
  static readonly ER_LOCK_DEADLOCK = ER_LOCK_DEADLOCK;
  static readonly ER_LOCK_WAIT_TIMEOUT = ER_LOCK_WAIT_TIMEOUT;
  static readonly ER_QUERY_INTERRUPTED = ER_QUERY_INTERRUPTED;
  static readonly ER_QUERY_TIMEOUT = ER_QUERY_TIMEOUT;
  static readonly ER_FILSORT_ABORT = ER_FILSORT_ABORT;
  static readonly ER_DB_CREATE_EXISTS = ER_DB_CREATE_EXISTS;
  static readonly ER_SERVER_SHUTDOWN = ER_SERVER_SHUTDOWN;
  static readonly ER_CONNECTION_KILLED = ER_CONNECTION_KILLED;
  static readonly CR_SERVER_GONE_ERROR = CR_SERVER_GONE_ERROR;
  static readonly CR_SERVER_LOST = CR_SERVER_LOST;
  static readonly ER_CLIENT_INTERACTION_TIMEOUT = ER_CLIENT_INTERACTION_TIMEOUT;

  /** @internal */
  buildStatementPool(): StatementPool {
    return new StatementPool(
      AbstractMysqlAdapter.typeCastConfigToInteger(this._config.statementLimit) as number,
    );
  }

  /** @internal */
  protected async mismatchedForeignKeyDetails({
    message,
    sql,
  }: {
    message: string;
    sql: string;
  }): Promise<Partial<MismatchedForeignKeyOptions>> {
    const referencing = /Referencing column '(\w+)' and referenced/i.exec(message);
    const foreignKeyPat = referencing ? referencing[1] : "\\w+";

    const match = new RegExp(
      String.raw`(?:CREATE|ALTER)\s+TABLE\s*(?:\`?\w+\`?\.)?\`?(?<table>\w+)\`?.+?` +
        String.raw`FOREIGN\s+KEY\s*\(\`?(?<foreign_key>${foreignKeyPat})\`?\)\s*` +
        String.raw`REFERENCES\s*(\`?(?<target_table>\w+)\`?)\s*\(\`?(?<primary_key>\w+)\`?\)`,
      "ims",
    ).exec(sql);

    const options: Partial<MismatchedForeignKeyOptions> = {};

    if (match) {
      options.table = match.groups!.table;
      options.foreignKey = match.groups!.foreign_key;
      options.targetTable = match.groups!.target_table;
      options.primaryKey = match.groups!.primary_key;
      options.primaryKeyColumn = await this.columnFor(
        match.groups!.target_table,
        match.groups!.primary_key,
      );
    }

    return options;
  }

  /**
   * @internal
   * @inventedArm then — PERMANENT
   */
  protected mismatchedForeignKey(
    message: string,
    {
      sql,
      binds,
      connectionPool,
    }: { sql: string | null; binds: unknown[]; connectionPool: AbstractAdapter["pool"] },
  ): MismatchedForeignKey | Promise<MismatchedForeignKey> {
    if (sql) {
      return this.mismatchedForeignKeyDetails({ message, sql }).then(
        (details) => new MismatchedForeignKey({ message, sql, binds, connectionPool, ...details }),
      );
    }
    return new MismatchedForeignKey({
      message,
      binds,
      connectionPool,
      queryParser: (sql) => this.mismatchedForeignKeyDetails({ message, sql }),
    });
  }

  /** @internal */
  protected versionString(fullVersionString: string | null | undefined): string {
    let matches: RegExpMatchArray | null;
    if (
      fullVersionString != null &&
      (matches = fullVersionString.match(/^(?:5\.5\.5-)?(\d+\.\d+\.\d+)/))
    ) {
      return matches[1];
    } else {
      throw new DatabaseVersionError(
        `Unable to parse MySQL version from ${rbInspect(fullVersionString)}`,
      );
    }
  }

  /** @internal */

  tableAliasLength(): number {
    return mysqlTableAliasLength();
  }

  override typeCast(value: unknown): unknown {
    return mysqlTypeCast.call(this, value);
  }

  override unquotedTrue(): number {
    return mysqlUnquotedTrue();
  }

  override unquotedFalse(): number {
    return mysqlUnquotedFalse();
  }

  /** @internal */
  override returningColumnValues(result: Result): unknown[] | null {
    return mysqlReturningColumnValues.call(this, result);
  }

  highPrecisionCurrentTimestamp(): Nodes.SqlLiteral {
    return arelSql("CURRENT_TIMESTAMP(6)");
  }

  override isWriteQuery(sql: string | null): boolean {
    return mysqlIsWriteQuery(sql);
  }

  castBoundValue(value: unknown): unknown {
    return mysqlCastBoundValue(value);
  }

  quotedBinary(value: BinaryData): string {
    return mysqlQuotedBinary(value);
  }

  unquoteIdentifier(identifier: string | null | undefined): string | null {
    return mysqlUnquoteIdentifier(identifier);
  }

  static columnNameMatcher(): RegExp {
    return mysqlColumnNameMatcher();
  }

  static columnNameWithOrderMatcher(): RegExp {
    return mysqlColumnNameWithOrderMatcher();
  }

  static quoteColumnName(name: unknown): string {
    return mysqlQuoteColumnName(name);
  }

  static quoteTableName(name: unknown): string {
    return mysqlQuoteTableName(name);
  }

  /** @internal */
  async maxAllowedPacket(): Promise<number | null> {
    return mysqlMaxAllowedPacket.call(this);
  }

  protected async loadEscapeState(): Promise<void> {
    const sqlMode = await this.selectValue("SELECT @@SESSION.sql_mode", "SCHEMA");
    this._escapeState = {
      noBackslashEscapes:
        typeof sqlMode === "string" && sqlMode.split(",").includes("NO_BACKSLASH_ESCAPES"),
    };
  }

  buildExplainClause(options: ExplainOption[] = []): Promise<string> {
    return mysqlBuildExplainClause.call(this, options);
  }
}

/** @internal */
interface WarningsConnection {
  warningCount: number;
  query(sql: string): Promise<{ toA(): unknown[][] } | null>;
}

export interface MysqlPreparedStatement {
  close(): void;
}

export class StatementPool extends ConnectionStatementPool<MysqlPreparedStatement> {
  /** @internal */
  protected override dealloc(stmt: MysqlPreparedStatement): void {
    stmt.close();
  }
}

/** @internal */
export interface AbstractMysqlAdapter {
  get databaseVersion(): Version | Promise<Version>;
}

export interface AbstractMysqlAdapter {
  /** @internal */
  _maxAllowedPacket?: number | null;

  readonly schemaCreation: MysqlSchemaCreation;

  updateTableDefinition(tableName: string, base?: unknown): MysqlTable;

  addIndex(
    tableName: string,
    columnName: string | string[],
    options?: AddIndexOptions,
  ): Promise<unknown>;

  createTable(
    tableName: string,
    options?: CreateTableOptions | ((t: TableDefinitionOf<this>) => void | Promise<void>),
    fn?: (t: TableDefinitionOf<this>) => void | Promise<void>,
  ): Promise<unknown>;

  removeForeignKey(
    fromTable: string,
    toTable?: string | null,
    options?: RemoveForeignKeyOptions,
  ): Promise<void>;
  internalStringOptionsForPrimaryKey(): Promise<Record<string, unknown>>;
  removeColumn(
    tableName: string,
    columnName: string,
    type?: string,
    options?: { ifExists?: boolean },
  ): Promise<void>;

  /** @internal */
  validPrimaryKeyOptions(): string[];

  /** @internal */
  createTableDefinition(name: string, options?: Record<string, unknown>): MysqlTableDefinition;

  /** @internal */
  defaultInsertValue: typeof mysqlDefaultInsertValue;

  /** @internal */
  dataSourceSql: typeof mysqlDataSourceSql;
}

include(AbstractMysqlAdapter, SchemaStatements);
AbstractMysqlAdapter.prototype.defaultInsertValue = mysqlDefaultInsertValue;
AbstractMysqlAdapter.prototype.dataSourceSql = mysqlDataSourceSql;
AbstractMysqlAdapter.prototype.newColumnFromField = newColumnFromField;
AbstractMysqlAdapter.prototype.explain = mysqlExplain;
AbstractMysqlAdapter.prototype.extractForeignKeyAction = mysqlExtractForeignKeyAction;

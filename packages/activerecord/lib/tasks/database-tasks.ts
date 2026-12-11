import "../constants.database-tasks.generated.js";
import type { DatabaseConfigOptions } from "../database-configurations/database-config.js";
import { DatabaseConfigurations } from "../database-configurations.js";
import type { RawConfigurations } from "../database-configurations.js";
import { HashConfig } from "../database-configurations/hash-config.js";
import { Migration, ProtectedEnvironmentError } from "../migration.js";
import type { ConnectionPool } from "../connection-adapters/abstract/connection-pool.js";
import type { BoundSchemaReflection } from "../connection-adapters/schema-cache.js";
import {
  type StringInquirer,
  getEnv,
  isBlank,
  isPresent,
  TopLevel,
  toSentence,
  trailsRoot,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { sort, union } from "@blazetrails/ruby-compat/array";
import { getCryptoAsync } from "@blazetrails/ruby-compat/crypto-adapter";
import { excToS } from "@blazetrails/ruby-compat/exc-to-s";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Kernel, constSet } from "@blazetrails/ruby-compat/include";
import { puts } from "@blazetrails/ruby-compat/io";
import { rbFLoad, resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { stdout, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Base } from "../base.js";
import { dumpSchemaAfterMigration } from "../active-record.js";
import { ActiveRecord } from "../namespaces.js";
import "./mysql-database-tasks.js";
import "./postgresql-database-tasks.js";
import "./sqlite-database-tasks.js";

export class DatabaseNotSupported extends StandardError {}

DatabaseNotSupported.prototype.name = "ActiveRecord::Tasks::DatabaseNotSupported";

export type SchemaFormat = "ts" | "js" | "sql";

export class DatabaseTasks {
  static readonly LOCAL_HOSTS: readonly string[] = ["127.0.0.1", "localhost"];

  private static _env: string | StringInquirer | null = null;

  static get env(): string | StringInquirer {
    return (this._env ??= TopLevel.Trails!.env);
  }

  static set env(value: string | StringInquirer | null) {
    this._env = value;
  }

  static get name(): string {
    return "primary";
  }
  static databaseConfiguration: DatabaseConfigurations | null = null;

  private static _dbDir: string | null = null;

  static get dbDir(): string {
    return (this._dbDir ??= TopLevel.Trails!.application!.config.paths().get("db")!.first()!);
  }

  static set dbDir(value: string) {
    this._dbDir = value;
  }
  private static _migrationsPaths: string[] | Promise<string[]> | null = null;

  static get migrationsPaths(): Promise<string[]> {
    return Promise.resolve(
      (this._migrationsPaths ??= TopLevel.Trails!.application!.config.paths()
        .get("db/migrate")!
        .toA()),
    );
  }

  static set migrationsPaths(value: string[]) {
    this._migrationsPaths = value;
  }

  static fixturesPath: string = "test/fixtures";
  private static _root: string | null = null;

  static get root(): string {
    return (this._root ??= TopLevel.Trails!.root()!.toString());
  }

  static set root(value: string) {
    this._root = value;
  }

  private static _seedLoader: { loadSeed(): void | Promise<void> } | null = null;

  static get seedLoader(): { loadSeed(): void | Promise<void> } | null {
    return (this._seedLoader ??= TopLevel.Trails!.application ?? null);
  }

  static set seedLoader(value: { loadSeed(): void | Promise<void> } | null) {
    this._seedLoader = value;
  }
  static structureDumpFlags: string | string[] | Record<string, string | string[]> | null = null;
  static structureLoadFlags: string | string[] | Record<string, string | string[]> | null = null;

  private static tasks: Map<RegExp | string, DatabaseTaskHandler | string>;

  static registerTask(pattern: RegExp | string, task: DatabaseTaskHandler | string): void {
    this.tasks ??= new Map();
    this.tasks.set(pattern, task);
  }

  static {
    this.registerTask(/mysql/, "ActiveRecord::Tasks::MySQLDatabaseTasks");
    this.registerTask(/trilogy/, "ActiveRecord::Tasks::MySQLDatabaseTasks");
    this.registerTask(/postgresql/, "ActiveRecord::Tasks::PostgreSQLDatabaseTasks");
    this.registerTask(/sqlite/, "ActiveRecord::Tasks::SQLiteDatabaseTasks");
  }

  /** @internal */
  private static classForAdapter(adapter: string | undefined): DatabaseTaskHandler {
    const [_key, task] =
      adapter === undefined
        ? []
        : ([...this.tasks].reverse().find(([pattern, _task]) => {
            if (typeof pattern === "string") return adapter.includes(pattern);
            pattern.lastIndex = 0;
            return pattern.test(adapter);
          }) ?? []);
    if (!task) {
      throw new DatabaseNotSupported(`Rake tasks not supported by '${adapter}' adapter`);
    }
    return typeof task === "string" ? (constGet(Object, task) as DatabaseTaskHandler) : task;
  }

  /** @internal */
  private static databaseAdapterFor(
    dbConfig: HashConfig,
    ...args: unknown[]
  ): DatabaseTaskInstance {
    const klass = this.classForAdapter(dbConfig.adapter);
    const converted =
      typeof klass.usingDatabaseConfigurations === "function" &&
      klass.usingDatabaseConfigurations();

    const config = converted ? dbConfig : dbConfig.configurationHash;
    const ctor = klass as unknown as new (
      config: HashConfig | DatabaseConfigOptions,
      ...args: unknown[]
    ) => DatabaseTaskInstance;
    return new ctor(config, ...args);
  }

  static async create(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<void> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    const { DatabaseAlreadyExists } = await import("../errors.js");
    try {
      await rbFSend(this.databaseAdapterFor(dbConfig, ...args), "create");
      if (isVerbose()) puts.call(stdout, `Created database '${dbConfig.database}'`);
    } catch (error) {
      if (error instanceof DatabaseAlreadyExists) {
        if (isVerbose()) puts.call(stderr, `Database '${dbConfig.database}' already exists`);
      } else {
        puts.call(stderr, excToS(error));
        puts.call(
          stderr,
          `Couldn't create '${dbConfig.database}' database. Please check your configuration.`,
        );
        throw error;
      }
    }
  }

  static async createAll(): Promise<void> {
    const dbConfig = (await this.migrationConnection()).pool.dbConfig as HashConfig;

    await this.eachLocalConfiguration(async (dbConfig) => {
      await this.create(dbConfig);
    });

    await this.migrationClass().establishConnection(dbConfig);
  }

  static async createCurrent(
    environment: string | StringInquirer = DatabaseTasks.env,
    name?: string,
  ): Promise<void> {
    await this.eachCurrentConfiguration(environment, name, async (dbConfig) => {
      await this.create(dbConfig);
    });
    await this.migrationClass().establishConnection(`:${environment}`);
  }

  static async drop(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<void> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    const { NoDatabaseError } = await import("../errors.js");
    try {
      await rbFSend(this.databaseAdapterFor(dbConfig, ...args), "drop");
      if (isVerbose()) puts.call(stdout, `Dropped database '${dbConfig.database}'`);
    } catch (error) {
      if (error instanceof NoDatabaseError) {
        puts.call(stderr, `Database '${dbConfig.database}' does not exist`);
      } else {
        puts.call(stderr, excToS(error));
        puts.call(stderr, `Couldn't drop database '${dbConfig.database}'`);
        throw error;
      }
    }
  }

  static async dropAll(): Promise<void> {
    await this.eachLocalConfiguration(async (dbConfig) => {
      await this.drop(dbConfig);
    });
  }

  static async dropCurrent(
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<void> {
    await this.eachCurrentConfiguration(environment, async (dbConfig) => {
      await this.drop(dbConfig);
    });
  }

  static async migrate(options?: { skipInitialize?: boolean }): Promise<undefined>;
  static async migrate(
    version: number | null,
    options?: { skipInitialize?: boolean },
  ): Promise<undefined>;
  static async migrate(
    version: number | null | { skipInitialize?: boolean } = null,
    options: { skipInitialize?: boolean } = {},
  ): Promise<undefined> {
    if (version !== null && typeof version === "object") {
      options = version;
      version = null;
    }
    const { skipInitialize = false } = options;
    const scope = getEnv("SCOPE");
    const verboseWas = Migration.verbose;
    Migration.verbose = isVerbose();
    try {
      this.checkTargetVersion();

      if (!skipInitialize) await initializeDatabase(this.migrationConnectionPool().dbConfig);

      const migrationsRan = await this.migrationConnectionPool().migrationContext.migrate(
        this.targetVersion(),
        (migration) => {
          if (isBlank(version)) {
            return isBlank(scope) || scope === migration.scope;
          } else {
            return migration.version === version;
          }
        },
      );
      if (isPresent(scope) && migrationsRan.length === 0) {
        Migration.nearestDelegate!.write(`No migrations ran. (using ${scope} scope)`);
      }

      this.migrationConnectionPool().schemaCache.clearBang();
    } finally {
      Migration.verbose = verboseWas;
    }
  }

  static async purge(configuration: HashConfig | string | Record<string, unknown>): Promise<void> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    await rbFSend(this.databaseAdapterFor(dbConfig), "purge");
  }

  static async purgeCurrent(
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<void> {
    await this.eachCurrentConfiguration(environment, async (dbConfig) => {
      await this.purge(dbConfig);
    });
    await this.migrationClass().establishConnection(`:${environment}`);
  }

  static async purgeAll(): Promise<void> {
    await this.eachLocalConfiguration(async (dbConfig) => {
      await this.purge(dbConfig);
    });
  }

  static async truncateAll(
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<void> {
    for (const dbConfig of this.configsFor({ envName: environment })) {
      await this.truncateTables(dbConfig);
    }
  }

  static async charset(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<string | null> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    return rbFSend(this.databaseAdapterFor(dbConfig, ...args), "charset") as Promise<string | null>;
  }

  static async charsetCurrent(
    envName: string | StringInquirer = DatabaseTasks.env,
    dbName: string = DatabaseTasks.name,
  ): Promise<string | null> {
    const dbConfig = this.configsFor({ envName, name: dbName });
    return this.charset(dbConfig!);
  }

  static async collation(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<string | null> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    return rbFSend(this.databaseAdapterFor(dbConfig, ...args), "collation") as Promise<
      string | null
    >;
  }

  static async collationCurrent(
    envName: string | StringInquirer = DatabaseTasks.env,
    dbName: string = DatabaseTasks.name,
  ): Promise<string | null> {
    const dbConfig = this.configsFor({ envName, name: dbName });
    return this.collation(dbConfig!);
  }

  static targetVersion(): number | null {
    const version = getEnv("VERSION");
    if (version !== undefined && !isEmpty(version)) return Number(rbStrToI(version));
    return null;
  }

  static checkTargetVersion(): void {
    const version = getEnv("VERSION");
    if (this.targetVersion() !== null && !Migration.isValidVersionFormat(version ?? "")) {
      throw new RuntimeError(`Invalid format of target version: \`VERSION=${version}\``);
    }
  }

  static checkSchemaFile(filename: string): void {
    if (!File.isExist(filename)) {
      let message = `${filename} doesn't exist yet. Run \`bin/trails db:migrate\` to create it, then try again.`;
      const root = trailsRoot();
      if (root != null) {
        message += ` If you do not intend to use a database, you should instead alter ${root}/config/application.rb to limit the frameworks that will be loaded.`;
      }
      Kernel.abort(message);
    }
  }

  static async checkProtectedEnvironmentsBang(
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<void> {
    if (getEnv("DISABLE_DATABASE_ENVIRONMENT_CHECK") !== undefined) return;

    for (const dbConfig of this.configsFor({ envName: environment })) {
      await checkCurrentProtectedEnvironmentBang(dbConfig);
    }
  }

  /** @internal */
  static configsFor(options: {
    envName?: string | StringInquirer;
    name: string;
    includeHidden?: boolean;
  }): HashConfig | undefined;
  /** @internal */
  static configsFor(options?: {
    envName?: string | StringInquirer;
    name?: undefined;
    includeHidden?: boolean;
  }): HashConfig[];
  /** @internal */
  static configsFor(
    options: {
      envName?: string | StringInquirer;
      name?: string;
      includeHidden?: boolean;
    } = {},
  ): HashConfig[] | HashConfig | undefined {
    return Base.configurations().configsFor(options as { name: string });
  }

  /** @internal */
  private static resolveConfiguration(configuration: unknown): HashConfig | null {
    return Base.configurations().resolve(configuration);
  }

  /** @internal */
  private static async eachCurrentConfiguration(
    environment: string | StringInquirer,
    name?: string | null | ((dbConfig: HashConfig) => unknown),
    block?: (dbConfig: HashConfig) => unknown,
  ): Promise<void> {
    if (block === undefined) [name, block] = [null, name as (dbConfig: HashConfig) => unknown];
    await eachCurrentEnvironment(environment, async (env) => {
      for (const dbConfig of this.configsFor({ envName: env })) {
        if (name != null && name !== dbConfig.name) continue;

        await block(dbConfig);
      }
    });
  }

  /** @internal */
  static async eachLocalConfiguration(block: (dbConfig: HashConfig) => unknown): Promise<void> {
    for (const dbConfig of Base.configurations().configsFor()) {
      if (!dbConfig.database) continue;

      if (this.isLocalDatabase(dbConfig)) {
        await block(dbConfig);
      } else {
        puts.call(
          stderr,
          `This task only modifies local databases. ${dbConfig.database} is on a remote host.`,
        );
      }
    }
  }

  /** @internal */
  private static isLocalDatabase(dbConfig: HashConfig): boolean {
    const host = dbConfig.host;
    return isBlank(host) || this.LOCAL_HOSTS.includes(host as string);
  }

  static cacheDumpFilename(dbConfig: HashConfig, options?: { schemaCachePath?: string }): string {
    return (
      options?.schemaCachePath ||
      dbConfig.schemaCachePath ||
      dbConfig.defaultSchemaCachePath(this.dbDir)
    );
  }

  static async dumpSchemaCache(
    connOrPool: { schemaCache: BoundSchemaReflection },
    filename: string,
  ): Promise<void> {
    await connOrPool.schemaCache.dumpTo(filename);
  }

  static clearSchemaCache(filename: string): void {
    FileUtils.rmF(filename, { verbose: false });
  }

  static async structureDump(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<void> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    const filename = args.shift() as string;
    const flags = this.structureDumpFlagsFor(dbConfig.adapter);
    await rbFSend(this.databaseAdapterFor(dbConfig, ...args), "structureDump", filename, flags);
  }

  static async structureLoad(
    configuration: HashConfig | string | Record<string, unknown>,
    ...args: unknown[]
  ): Promise<void> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    const filename = args.shift() as string;
    const flags = this.structureLoadFlagsFor(dbConfig.adapter);
    await rbFSend(this.databaseAdapterFor(dbConfig, ...args), "structureLoad", filename, flags);
  }

  /** @internal */
  private static structureDumpFlagsFor(adapter: string | undefined): string | string[] | null {
    const structureDumpFlags = this.structureDumpFlags;
    if (
      structureDumpFlags !== null &&
      !Array.isArray(structureDumpFlags) &&
      typeof structureDumpFlags === "object"
    ) {
      return adapter === undefined ? null : (structureDumpFlags[adapter] ?? null);
    }
    return structureDumpFlags;
  }

  /** @internal */
  private static structureLoadFlagsFor(adapter: string | undefined): string | string[] | null {
    const structureLoadFlags = this.structureLoadFlags;
    if (
      structureLoadFlags !== null &&
      !Array.isArray(structureLoadFlags) &&
      typeof structureLoadFlags === "object"
    ) {
      return adapter === undefined ? null : (structureLoadFlags[adapter] ?? null);
    }
    return structureLoadFlags;
  }

  static schemaDumpPath(
    dbConfig: HashConfig,
    format: SchemaFormat = dbConfig.schemaFormat(),
  ): string | null {
    const envSchema = getEnv("SCHEMA");
    if (envSchema !== undefined) return envSchema;

    const filename = dbConfig.schemaDump(format);
    if (filename == null) return null;

    if (File.dirname(filename) === this.dbDir) return filename;
    return File.join(this.dbDir, filename);
  }

  /** @missingRailsArgs dump — PERMANENT */
  static async dumpSchema(
    dbConfig: HashConfig,
    format: SchemaFormat = dbConfig.schemaFormat(),
  ): Promise<void> {
    if (dbConfig.schemaDump() == null) return;

    const filename = this.schemaDumpPath(dbConfig, format);
    if (filename == null) return;

    FileUtils.mkdirP(this.dbDir);
    switch (format) {
      case "ts":
      case "js": {
        const { SchemaDumper } = await import("../connection-adapters/abstract/schema-dumper.js");
        const migrationConnectionPool = this.migrationConnectionPool();
        await File.open(filename, "w:utf-8", async (file) => {
          await SchemaDumper.dump(migrationConnectionPool, file, {
            tableNamePrefix: Base.tableNamePrefix,
            tableNameSuffix: Base.tableNameSuffix,
            schemaFormat: format,
          });
        });
        break;
      }
      case "sql":
        await this.structureDump(dbConfig, filename);
        if (await this.migrationConnectionPool().schemaMigration.tableExists()) {
          await File.open(filename, "a", async (f) => {
            f.puts(await (await this.migrationConnection()).dumpSchemaInformation!());
            f.print("\n");
          });
        }
        break;
    }
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  static async loadSchema(
    dbConfig: HashConfig,
    format: SchemaFormat = dbConfig.schemaFormat(),
    file?: string,
  ): Promise<void> {
    let verboseWas: boolean | undefined;
    try {
      file ??= this.schemaDumpPath(dbConfig, format) ?? undefined;
      if (file == null) return;
      file = resolveTsThenJs(file);

      verboseWas = Migration.verbose;
      Migration.verbose = isVerbose() && getEnv("VERBOSE") !== undefined;
      this.checkSchemaFile(file);

      switch (format) {
        case "ts":
        case "js":
          await rbFLoad(file);
          break;
        case "sql":
          await this.structureLoad(dbConfig, file);
          break;
        default:
          throw new ArgumentError(`unknown format :${format as string}`);
      }

      await this.migrationConnectionPool().internalMetadata.createTableAndSetFlags(
        dbConfig.envName,
        await this.schemaSha1(file),
      );
    } finally {
      Migration.verbose = verboseWas;
    }
  }

  static async loadSchemaCurrent(
    format: SchemaFormat | null = null,
    file?: string,
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<void> {
    await this.eachCurrentConfiguration(environment, async (dbConfig) => {
      await this.withTemporaryConnection(dbConfig, async () => {
        await this.loadSchema(dbConfig, format ?? dbConfig.schemaFormat(), file);
      });
    });
  }

  static async loadSeed(): Promise<void> {
    if (this.seedLoader) {
      await this.seedLoader.loadSeed();
    } else {
      throw new RuntimeError(
        "You tried to load seed data, but no seed loader is specified. Please specify seed " +
          "loader with ActiveRecord::Tasks::DatabaseTasks.seed_loader = your_seed_loader\n" +
          "Seed loader should respond to load_seed method",
      );
    }
  }

  static async migrateStatus(): Promise<void> {
    if (!(await this.migrationConnectionPool().schemaMigration.tableExists())) {
      Kernel.abort("Schema migrations table does not exist yet.");
    }
    const rows = await this.migrationConnectionPool().migrationContext.migrationsStatus();
    const center = (s: string, w: number) => {
      const pad = w - s.length;
      const left = Math.floor(pad / 2);
      return " ".repeat(left) + s + " ".repeat(pad - left);
    };
    puts.call(stdout, `\ndatabase: ${this.migrationConnectionPool().dbConfig.database}\n\n`);
    puts.call(stdout, `${center("Status", 8)}  ${"Migration ID".padEnd(14)}  Migration Name`);
    puts.call(stdout, "-".repeat(50));
    for (const [status, version, name] of rows) {
      puts.call(stdout, `${center(status, 8)}  ${version.padEnd(14)}  ${name}`);
    }
    puts.call(stdout);
  }

  static async migrateAll(): Promise<void> {
    const configs = Base.configurations().configsFor({
      envName: DatabaseTasks.env,
    });

    for (const dbConfig of configs) {
      await initializeDatabase(dbConfig);
    }

    if (configs.length === 1 && (configs[0] as { isPrimary?(): boolean }).isPrimary?.()) {
      await this.migrate({ skipInitialize: true });
      return;
    }

    const mappedVersions = await this.dbConfigsWithVersions();
    for (const [version, dbConfigs] of sort(Array.from(mappedVersions))) {
      for (const dbConfig of dbConfigs) {
        await this.withTemporaryConnection(dbConfig, async () => {
          await this.migrate(version, { skipInitialize: true });
        });
      }
    }
  }

  static async prepareAll(): Promise<void> {
    let seed = false;
    let dumpDbConfigs: HashConfig[] = [];

    await this.eachCurrentConfiguration(this.env, async (dbConfig) => {
      const databaseInitialized = await initializeDatabase(dbConfig);
      if (databaseInitialized && dbConfig.seeds) seed = true;
    });

    await eachCurrentEnvironment(this.env, async (environment) => {
      const mappedVersions = await this.dbConfigsWithVersions(environment);
      for (const [version, dbConfigs] of sort(Array.from(mappedVersions))) {
        dumpDbConfigs = union(dumpDbConfigs, dbConfigs);

        for (const dbConfig of dbConfigs) {
          await this.withTemporaryPool(dbConfig, async (pool) => {
            await pool.migrationContext.migrate(version ?? null);
          });
        }
      }
    });

    if (dumpSchemaAfterMigration()) {
      for (const dbConfig of dumpDbConfigs) {
        await this.withTemporaryPool(dbConfig, async () => {
          await this.dumpSchema(dbConfig);
        });
      }
    }

    if (seed) await this.loadSeed();
  }

  static async dbConfigsWithVersions(
    environment: string | StringInquirer = DatabaseTasks.env,
  ): Promise<Map<number, HashConfig[]>> {
    const dbConfigsWithVersions = new Map<number, HashConfig[]>();
    await this.withTemporaryPoolForEach({ env: environment }, async (pool) => {
      const dbConfig = pool.dbConfig;
      const versionsToRun = await pool.migrationContext.pendingMigrationVersions();
      const targetVersion = this.targetVersion();
      for (const version of versionsToRun) {
        if (targetVersion !== null && targetVersion !== Number(version)) continue;
        const list = dbConfigsWithVersions.get(version) ?? [];
        list.push(dbConfig);
        dbConfigsWithVersions.set(version, list);
      }
    });
    return dbConfigsWithVersions;
  }

  /** @internal */
  static async withTemporaryPool<T>(
    dbConfig: HashConfig,
    fn: (pool: ConnectionPool) => Promise<T>,
    { clobber = false }: { clobber?: boolean } = {},
  ): Promise<T> {
    const migrationClass = this.migrationClass();
    const originalDbConfig = migrationClass.connectionDbConfig();
    try {
      const pool = await migrationClass.connectionHandler.establishConnection(dbConfig, {
        clobber,
      });
      return await fn(pool);
    } finally {
      await migrationClass.connectionHandler.establishConnection(originalDbConfig, {
        clobber,
      });
    }
  }

  static async withTemporaryConnection<T>(
    dbConfig: HashConfig,
    fn: (
      adapter: import("../connection-adapters/abstract-adapter.js").AbstractAdapter,
    ) => Promise<T>,
    { clobber = false }: { clobber?: boolean } = {},
  ): Promise<T> {
    return this.withTemporaryPool(dbConfig, async (pool) => fn(await pool.leaseConnection()), {
      clobber,
    });
  }

  static async withTemporaryPoolForEach<T>(
    {
      env = DatabaseTasks.env,
      name,
      clobber = false,
    }: { env?: string | StringInquirer; name?: string; clobber?: boolean } = {},
    block: (pool: ConnectionPool) => Promise<T>,
  ): Promise<T | HashConfig[]> {
    if (name != null) {
      const dbConfig = this.migrationClass().configurations().configsFor({ envName: env, name });
      return await this.withTemporaryPool(dbConfig!, block, { clobber });
    } else {
      const dbConfigs = this.migrationClass().configurations().configsFor({ envName: env, name });
      for (const dbConfig of dbConfigs) {
        await this.withTemporaryPool(dbConfig, block, { clobber });
      }
      return dbConfigs;
    }
  }

  static migrationClass(): typeof Base {
    return Base;
  }

  static migrationConnection(): Promise<
    import("../connection-adapters/abstract-adapter.js").AbstractAdapter
  > {
    return this.migrationClass().leaseConnection();
  }

  static migrationConnectionPool(): ConnectionPool {
    return this.migrationClass().connectionPool();
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  static async schemaUpToDate(
    configuration: unknown,
    _: unknown = null,
    file?: string,
  ): Promise<boolean> {
    const dbConfig = this.resolveConfiguration(configuration)!;
    file ??= this.schemaDumpPath(dbConfig) ?? undefined;
    if (file != null) file = resolveTsThenJs(file);
    if (!(file != null && File.isExist(file))) return true;

    return await this.withTemporaryPool(dbConfig, async (pool) => {
      const internalMetadata = pool.internalMetadata;
      if (internalMetadata.enabled == null || internalMetadata.enabled === false) return false;
      if (!(await internalMetadata.tableExists())) return false;

      return (await internalMetadata.get("schema_sha1")) === (await this.schemaSha1(file));
    });
  }

  /** @internal */
  private static async schemaSha1(file: string): Promise<string> {
    const bytes = File.read(file);
    const crypto = await getCryptoAsync();
    const hash = crypto.createHash("sha1");
    hash.update(bytes);
    return hash.digest("hex");
  }

  static async setupInitialDatabaseYaml(): Promise<RawConfigurations> {
    if (TopLevel.Trails === undefined) return {};

    return (await TopLevel.Trails.application!.config.loadDatabaseYaml()) as RawConfigurations;
  }

  static forEach(databases: RawConfigurations | HashConfig[], fn: (name: string) => void): void {
    const databaseConfigs = new DatabaseConfigurations(databases).configsFor({
      envName: this.env,
    });

    if (databaseConfigs.length === 1) return;

    for (const dbConfig of databaseConfigs) {
      if (dbConfig instanceof HashConfig && !dbConfig.databaseTasks()) continue;

      fn(dbConfig.name);
    }
  }

  static raiseForMultiDb(
    environment: string | StringInquirer | undefined,
    opts: { command: string },
  ): void {
    environment ??= DatabaseTasks.env;
    const dbConfigs = this.configsFor({ envName: environment });

    if (dbConfigs.length > 1) {
      const dbsList: string[] = [];

      for (const db of dbConfigs) {
        dbsList.push(`${opts.command}:${db.name}`);
      }

      throw new RuntimeError(
        `You're using a multiple database application. To use \`${opts.command}\` you must ` +
          `run the namespaced task with a VERSION. Available tasks are ${toSentence(dbsList)}.`,
      );
    }
  }

  /** @internal */
  static async truncateTables(dbConfig: HashConfig): Promise<void> {
    await this.withTemporaryConnection(dbConfig, async (conn) => {
      await conn.truncateTables(...(await conn.tables()));
    });
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  static async reconstructFromSchema(dbConfig: HashConfig, file?: string): Promise<void> {
    file ??= this.schemaDumpPath(dbConfig, dbConfig.schemaFormat()) ?? undefined;
    if (file != null) file = resolveTsThenJs(file);
    if (file !== undefined) this.checkSchemaFile(file);

    const { NoDatabaseError } = await import("../errors.js");
    await this.withTemporaryPool(
      dbConfig,
      async () => {
        try {
          if (await this.schemaUpToDate(dbConfig, null, file)) {
            if (getEnv("SKIP_TEST_DATABASE_TRUNCATE") === undefined) {
              await this.truncateTables(dbConfig);
            }
          } else {
            await this.purge(dbConfig);
            await this.loadSchema(dbConfig, dbConfig.schemaFormat(), file);
          }
        } catch (error) {
          if (!(error instanceof NoDatabaseError)) throw error;
          await this.create(dbConfig);
          await this.loadSchema(dbConfig, dbConfig.schemaFormat(), file);
        }
      },
      { clobber: true },
    );
  }

  static async dumpAll(): Promise<void> {
    await this.withTemporaryPoolForEach({}, async (pool) => {
      const dbConfig = pool.dbConfig;
      await DatabaseTasks.dumpSchema(
        dbConfig,
        (getEnv("SCHEMA_FORMAT") as SchemaFormat | undefined) || dbConfig.schemaFormat(),
      );
    });
  }
}

constSet(ActiveRecord.Tasks, "DatabaseTasks", DatabaseTasks);

export interface DatabaseTaskInstance {
  create?(): Promise<unknown>;
  drop?(): Promise<void>;
  purge?(): Promise<void>;
  charset?(): Promise<string | null>;
  collation?(): Promise<string | null>;
  structureDump?(filename: string, flags?: string | string[] | null): Promise<void>;
  structureLoad?(filename: string, flags?: string | string[] | null): Promise<void>;
}

export interface DatabaseTaskHandler {
  new (...args: never[]): DatabaseTaskInstance;
  usingDatabaseConfigurations?(): boolean;
}

/** @internal */
export function isVerbose(): boolean {
  const v = getEnv("VERBOSE");
  return v !== undefined ? v !== "false" : true;
}

/** @internal */
export async function eachCurrentEnvironment(
  environment: string | StringInquirer,
  block: (env: string | StringInquirer) => unknown,
): Promise<(string | StringInquirer)[]> {
  const environments = [environment];
  if (
    rbEqual(environment, "development") &&
    getEnv("SKIP_TEST_DATABASE") === undefined &&
    getEnv("DATABASE_URL") === undefined
  ) {
    environments.push("test");
  }
  for (const env of environments) await block(env);
  return environments;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder
 */
export async function checkCurrentProtectedEnvironmentBang(dbConfig: HashConfig): Promise<void> {
  const { NoDatabaseError } = await import("../errors.js");
  const { EnvironmentMismatchError } = await import("../migration.js");
  await DatabaseTasks.withTemporaryPool(dbConfig, async (pool) => {
    try {
      const migrationContext = pool.migrationContext;
      const current = migrationContext.currentEnvironment;
      const stored = await migrationContext.lastStoredEnvironment();

      if (await migrationContext.protectedEnvironment()) {
        throw new ProtectedEnvironmentError(stored!);
      }

      if (stored && stored !== current) {
        throw new EnvironmentMismatchError({ current, stored });
      }
    } catch (error) {
      if (error instanceof NoDatabaseError) return;
      throw error;
    }
  });
}

/** @internal */
export async function initializeDatabase(dbConfig: HashConfig): Promise<boolean> {
  const { NoDatabaseError } = await import("../errors.js");
  return DatabaseTasks.withTemporaryPool(dbConfig, async () => {
    let alreadyInitialized: boolean | null = false;
    for (;;) {
      try {
        alreadyInitialized =
          await DatabaseTasks.migrationConnectionPool().schemaMigration.tableExists();
        break;
      } catch (error) {
        if (!(error instanceof NoDatabaseError)) throw error;
        await DatabaseTasks.create(dbConfig);
      }
    }
    if (!alreadyInitialized) {
      let schemaDumpPath = DatabaseTasks.schemaDumpPath(dbConfig);
      if (schemaDumpPath != null) schemaDumpPath = resolveTsThenJs(schemaDumpPath);
      if (schemaDumpPath != null && File.isExist(schemaDumpPath)) {
        await DatabaseTasks.loadSchema(dbConfig);
      }
    }
    return !alreadyInitialized;
  });
}

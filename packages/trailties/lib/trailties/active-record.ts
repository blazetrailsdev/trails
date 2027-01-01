import "../constants.trailties-active-record.generated.js";
import "./active-model.js";
import "./action-controller.js";
import {
  type BroadcastLogger,
  include,
  isPresent,
  JSON,
  Logger,
  onLoad,
  Reloader,
  TopLevel,
  upcaseFirst,
} from "@blazetrails/activesupport";
import { DSL } from "@blazetrails/rake";
import { File } from "@blazetrails/ruby-compat/file";
import { except, block } from "@blazetrails/ruby-compat/hash";
import { rbModGt } from "@blazetrails/ruby-compat/include";
import { STDERR, STDOUT } from "@blazetrails/ruby-compat/io";
import { rbFLoad, rbFRequireFile, resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { rbInspect, rbObjRespondTo, rbModName, rbModToS } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { prepend } from "@blazetrails/ruby-compat/include";
import { Callbacks, type ActionController } from "@blazetrails/actionpack";
import * as ActiveRecord from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Fixture } from "@blazetrails/activerecord/fixtures.js";
import { JobCheckpoints } from "@blazetrails/activerecord/trailties/job-checkpoints.js";
import { JobRuntime } from "@blazetrails/activerecord/trailties/job-runtime.js";
import "@blazetrails/activerecord/destroy-association-async-job";
import type { Base as ActiveJobBase, Continuable } from "@blazetrails/activejob";
import {
  ActiveRecordError,
  AsynchronousQueriesTracker,
  AutoFilteredParameters,
  Base,
  ConnectionPool,
  ControllerRuntime,
  LogSubscriber,
  QueryCache,
  SchemaReflection,
  Migration,
  deprecator,
  QueryLogs,
  type AutoFilteredParametersApp,
} from "@blazetrails/activerecord";
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";
import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";
import {
  Encryption,
  EncryptedFixtures,
  ExtendedDeterministicQueries,
  ExtendedDeterministicUniquenessValidator,
} from "@blazetrails/activerecord/encryption";
import type { Application } from "../application.js";
import { Trails } from "../trails.js";
import { Trailtie as BaseTrailtie } from "../trailtie.js";
import { Engine } from "../engine.js";

export type ActiveRecordEncryptionConfig = Parameters<typeof Encryption.configure>[0];

export interface ActiveRecordConfig {
  [key: string]: unknown;
  encryption: ActiveRecordEncryptionConfig;
  useSchemaCacheDump: boolean;
  checkSchemaCacheDumpVersion: boolean;
  /** @noRailsEquivalent PERMANENT */
  warmSchemaCache: boolean;
  maintainTestSchema: boolean;
  hasManyInversing: boolean;
  automaticScopeInversing?: boolean;
  verifyForeignKeysForFixtures?: boolean;
  runCommitCallbacksOnFirstSavedInstancesInTransaction?: boolean;
  useYamlUnsafeLoad?: boolean;
  raiseIntWiderThan64bit?: boolean;
  yamlColumnPermittedClasses?: unknown[];
  sqlite3AdapterStrictStringsByDefault?: boolean;
  destroyAssociationAsyncJob?: unknown;
  destroyAssociationAsyncBatchSize?: number | null;
  tableNamePrefix?: string;
  tableNameSuffix?: string;
  postgresqlAdapterDecodeDates?: boolean;
  queryLogTagsEnabled: boolean;
  queryLogTags: string[];
  queryLogTagsFormat: "legacy" | "sqlcommenter";
  cacheQueryLogTags: boolean;
  queryLogTagsPrependComment: boolean;
  raiseOnAssignToAttrReadonly: boolean;
  partialInserts?: boolean;
  belongsToRequiredByDefault?: boolean;
  belongsToRequiredValidatesForeignKey: boolean;
  generateSecureTokenOn: "create" | "initialize";
  deprecatedAssociationsOptions: { mode?: "warn" | "raise" | "notify"; backtrace?: boolean };
  useLegacySignedIdVerifier?: "generateAndVerify" | "verify" | false | null;
  queues: Record<string, unknown>;
  migrationError?: "page_load" | false;
  verboseQueryLogs?: boolean;
  dumpSchemaAfterMigration?: boolean;
  schemaFormat?: string;
  attributesForInspect?: string[] | "all";
  databaseSelector?: Record<string, unknown> | null;
  databaseResolver?: unknown;
  databaseResolverContext?: unknown;
  shardSelector?: { lock?: boolean } | null;
  shardResolver?: ((request: unknown) => unknown) | null;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    activeRecord: ActiveRecordConfig;
  }
}

const setTimeZoneAwareAttributes = (base: typeof Base): void => {
  base.timeZoneAwareAttributes = true;
};

const pushTimestamptzToTimeZoneAwareTypes = (base: typeof Base): void => {
  base.timeZoneAwareTypes.push("timestamptz");
};

const setLogSubscriberBacktraceCleaner = (): void => {
  LogSubscriber.backtraceCleaner = Trails.backtraceCleaner;
};

const onPostgresqlAdapterLoadedPushTimestamptz = (): void => {
  onLoad("active_record", pushTimestamptzToTimeZoneAwareTypes);
};

const installEncryptionExtendedQueries = (): void => {
  if (Encryption.config.extendQueries) {
    ExtendedDeterministicQueries.installSupport();
    ExtendedDeterministicUniquenessValidator.installSupport();
  }
};

/** @noRailsEquivalent PERMANENT */
interface QueryLogsContext {
  connection: {
    pool: { dbConfig: { socket?: string; host?: string; database?: string } };
  };
}

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("activeRecord", {
      encryption: {},
      useSchemaCacheDump: true,
      checkSchemaCacheDumpVersion: true,
      warmSchemaCache: true,
      maintainTestSchema: true,
      hasManyInversing: false,
      queryLogTagsEnabled: false,
      queryLogTags: ["application"],
      queryLogTagsFormat: "legacy",
      cacheQueryLogTags: false,
      queryLogTagsPrependComment: false,
      raiseOnAssignToAttrReadonly: false,
      belongsToRequiredValidatesForeignKey: true,
      generateSecureTokenOn: "create",
      deprecatedAssociationsOptions: { mode: "warn", backtrace: false },
      useLegacySignedIdVerifier: "generateAndVerify",
      queues: {},
    } satisfies ActiveRecordConfig);

    this.config.appGenerators((g) =>
      (g as unknown as Record<string, (namespace: string, configuration: object) => void>).orm(
        "active-record",
        { migration: true, timestamps: true },
      ),
    );

    this.rakeTasks(async () => {
      DSL.namespace("db", () => {
        DSL.task(
          "load_config",
          block(async () => {
            let engine: Engine | undefined;
            if (
              TopLevel.ENGINE_ROOT !== undefined &&
              (engine = await Engine.find(TopLevel.ENGINE_ROOT))
            ) {
              const paths = engine.paths().get("db/migrate")!;
              if (paths.existent()) {
                DatabaseTasks.migrationsPaths = [
                  ...(await DatabaseTasks.migrationsPaths),
                  ...paths.toA(),
                ];
              }
            }
          }),
        );
      });

      await rbFLoad(`trailties/databases${File.extname(import.meta.filename)}`);
    });

    this.console(async (app) => {
      if ((app as Application).isSandbox()) {
        await rbFRequireFile("trailties/console-sandbox");
      }
      if (!Logger.isLoggerOutputsTo(Trails.logger!, STDERR, STDOUT)) {
        const console = new Logger(STDERR);
        console.level = Trails.logger!.level;
        (Trails.logger as BroadcastLogger).broadcastTo(console);
      }
      ActiveRecord.setVerboseQueryLogs(false);
      ActiveRecord.Base.attributesForInspect = ":all";
    });

    Object.assign(this.config.actionDispatch.rescueResponses, {
      "ActiveRecord::RecordNotFound": ":not_found",
      "ActiveRecord::StaleObjectError": ":conflict",
      "ActiveRecord::RecordInvalid": ":unprocessable_entity",
      "ActiveRecord::RecordNotSaved": ":unprocessable_entity",
    });

    this.config.eagerLoadNamespaces.push(ActiveRecord.ActiveRecord);

    this.initializer("active_record.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("activeRecord", deprecator());
    });

    this.initializer("active_record.initialize_timezone", () => {
      onLoad("active_record", { runOnce: true }, setTimeZoneAwareAttributes);
    });

    this.initializer("active_record.postgresql_time_zone_aware_types", () => {
      onLoad(
        "active_record_postgresqladapter",
        { runOnce: true },
        onPostgresqlAdapterLoadedPushTimestamptz,
      );
    });

    this.initializer("active_record.logger", () => {
      onLoad("active_record", function (this: typeof ActiveRecord.Base) {
        this.logger ??= Trails.logger;
      });
    });

    this.initializer("active_record.backtrace_cleaner", () => {
      onLoad("active_record", { runOnce: true }, setLogSubscriberBacktraceCleaner);
    });

    this.initializer("active_record.migration_error", (app) => {
      const cfg = this.config.activeRecord;
      if (cfg.migrationError === "page_load") {
        this.config.appMiddleware().insertAfter(Callbacks, Migration.CheckPending, {
          fileWatcher: app.config.fileWatcher,
        });
      }
    });

    this.initializer("active_record.cache_versioning_support", () => {
      this.config.afterInitialize((app) => {
        onLoad("active_record", () => {
          if (app.config.activeRecord.cacheVersioning && Trails.cache) {
            const klass = Trails.cache.constructor as (new () => object) & {
              supportsCacheVersioning?(): boolean;
            };
            if (!klass.supportsCacheVersioning?.()) {
              throw new RuntimeError(`
You're using a cache store that doesn't support native cache versioning.
Your best option is to upgrade to a newer version of ${rbModToS(klass)}
that supports cache versioning (${rbModToS(klass)}.supports_cache_versioning? #=> true).

Next best, switch to a different cache store that does support cache versioning:
https://guides.rubyonrails.org/caching_with_rails.html#cache-stores.

To keep using the current cache store, you can turn off cache versioning entirely:

    config.active_record.cache_versioning = false

`);
            }
          }
        });
      });
    });

    this.initializer("active_record.copy_schema_cache_config", () => {
      const cfg = this.config.activeRecord;
      SchemaReflection.useSchemaCacheDump = cfg.useSchemaCacheDump;
      SchemaReflection.checkSchemaCacheDumpVersion = cfg.checkSchemaCacheDumpVersion;
    });

    this.initializer("active_record.define_attribute_methods", (app) => {
      const checkSchemaCacheDumpVersion = this.config.activeRecord.checkSchemaCacheDumpVersion;
      this.config.afterInitialize(() => {
        onLoad("active_record", async (base: typeof Base) => {
          if (!checkSchemaCacheDumpVersion && app.config.eagerLoad && !Trails.env.isLocal()) {
            try {
              for (const model of base.descendants) {
                if (await model.connectionPool().schemaReflection.isCached(model.tableName!)) {
                  model.defineAttributeMethods();
                }
              }
            } catch (error) {
              if (!(error instanceof ActiveRecordError)) throw error;
              console.warn(
                `Failed to define attribute methods because of ${rbModName(error.constructor)}: ${error.message}`,
              );
            }
          }
        });
      });
    });

    this.initializer("active_record.sqlite3_adapter_strict_strings_by_default", () => {
      this.config.afterInitialize(() => {
        if (this.config.activeRecord.sqlite3AdapterStrictStringsByDefault) {
          onLoad("active_record_sqlite3adapter", function (this: typeof SQLite3Adapter) {
            this.strictStringsByDefault = true;
          });
        }
      });
    });

    this.initializer("active_record.postgresql_adapter_decode_dates", () => {
      this.config.afterInitialize(() => {
        if (this.config.activeRecord.postgresqlAdapterDecodeDates) {
          onLoad("active_record_postgresqladapter", function (this: typeof PostgreSQLAdapter) {
            this.decodeDates = true;
          });
        }
      });
    });

    this.initializer("active_record.set_configs", () => {
      const configs = this.config.get("activeRecord") as Record<string, unknown>;

      this.config.afterInitialize(() => {
        for (const [k, v] of Object.entries(configs)) {
          if (k === "encryption") continue;
          const setter = `set${upcaseFirst(k)}`;
          if (rbObjRespondTo(ActiveRecord, setter)) {
            (ActiveRecord as unknown as Record<string, (v: unknown) => void>)[setter](v);
          }
        }
      });

      onLoad("active_record", (base: typeof Base) => {
        const configsUsedInOtherInitializers = except(
          configs,
          "migrationError",
          "databaseSelector",
          "databaseResolver",
          "databaseResolverContext",
          "shardSelector",
          "shardResolver",
          "queryLogTagsEnabled",
          "queryLogTags",
          "queryLogTagsFormat",
          "cacheQueryLogTags",
          "queryLogTagsPrependComment",
          "sqlite3AdapterStrictStringsByDefault",
          "checkSchemaCacheDumpVersion",
          "useSchemaCacheDump",
          "postgresqlAdapterDecodeDates",
          "useLegacySignedIdVerifier",
          "warmSchemaCache",
        );

        for (const [k, v] of Object.entries(configsUsedInOtherInitializers)) {
          if (k === "encryption") continue;
          const setter = `set${upcaseFirst(k)}`;
          if (rbObjRespondTo(ActiveRecord, setter)) {
            (ActiveRecord as unknown as Record<string, (v: unknown) => void>)[setter](v);
          } else {
            (base as unknown as Record<string, unknown>)[k] = v;
          }
        }
      });
    });

    this.initializer("active_record.initialize_database", async () => {
      let initializeDatabase: Promise<unknown> | undefined;
      onLoad("active_record", (base: typeof Base) => {
        initializeDatabase = (async () => {
          base.configurations(
            (await Trails.application!.config.databaseConfiguration()) as Parameters<
              typeof base.configurations
            >[0],
          );

          await base.establishConnection();
        })();
      });
      await initializeDatabase;
    });

    let activeRecord: typeof Base | undefined;
    onLoad("active_record", (base: typeof Base) => {
      activeRecord = base;
    });
    const warmPools = new WeakSet<ConnectionPool>();
    const triedPools = new WeakSet<ConnectionPool>();
    const warming = new WeakMap<ConnectionPool, Promise<void>>();
    const coldPools = (base: typeof Base): ConnectionPool[] => {
      const pools: ConnectionPool[] = [];
      base.connectionHandler.eachConnectionPool((pool) => {
        if (!warmPools.has(pool)) pools.push(pool);
      });
      return pools;
    };
    const loadSchemaCache = async (pool: ConnectionPool): Promise<void> => {
      warmPools.delete(pool);
      triedPools.add(pool);
      const warn = (error: Error) =>
        console.warn(
          `Failed to load the schema cache because of ${error.constructor.name}: ${error.message}`,
        );
      try {
        const { configurationHash } = pool.dbConfig;
        const isExisting = await pool.dbConfig
          .adapterClass()
          .databaseExists(configurationHash)
          .catch((error: unknown) => {
            if (!(error instanceof ArgumentError)) throw error;
            warn(error);
            warmPools.add(pool);
            return false;
          });
        if (!isExisting) return;
        await pool.schemaReflection.loadAllBang(pool);
        warmPools.add(pool);
      } catch (error) {
        if (!(error instanceof ActiveRecordError)) throw error;
        warn(error);
      }
    };
    const warmSchemaCache = async (
      pools: Iterable<ConnectionPool>,
      reload: boolean,
    ): Promise<void> => {
      if (!this.config.activeRecord.warmSchemaCache) return;
      const loads = [...pools].map((pool) => {
        let load = reload ? undefined : warming.get(pool);
        if (load === undefined) {
          const started: Promise<void> = loadSchemaCache(pool).finally(() => {
            if (warming.get(pool) === started) warming.delete(pool);
          });
          warming.set(pool, (load = started));
        }
        return load;
      });
      await Promise.all(loads);
    };
    /** @noRailsEquivalent PERMANENT */
    this.config.toPrepare(async () => {
      if (Trails.env.isTest() || activeRecord === undefined) return;
      await warmSchemaCache(activeRecord.connectionHandler.connectionPoolList("all"), true);
    });
    /** @noRailsEquivalent PERMANENT */
    this.config.afterInitialize(async (app) => {
      const warmNewPools = async (): Promise<void> => {
        if (Trails.env.isTest() || activeRecord === undefined) return;
        const pools = coldPools(activeRecord).filter((pool) => !triedPools.has(pool));
        await warmSchemaCache(pools, false);
      };
      await warmNewPools();
      if (app.config.isReloadingEnabled()) app.reloader.toPrepare(warmNewPools);
    });

    this.initializer("active_record.set_reloader_hooks", () => {
      onLoad("active_record", (base: typeof Base) => {
        Reloader.beforeClassUnload(async () => {
          if (base.isConnected()) {
            base.clearCacheBang();
            await base.connectionHandler.clearReloadableConnectionsBang("all");
          }
        });
      });
    });

    this.initializer("active_record.set_executor_hooks", () => {
      QueryCache.installExecutorHooks();
      AsynchronousQueriesTracker.installExecutorHooks();
      ConnectionPool.installExecutorHooks();
      /** @noRailsEquivalent PERMANENT */
      this.config.afterInitialize((app) => {
        app.executor.toRun(() => {
          if (activeRecord === undefined) return undefined;
          const pools = coldPools(activeRecord);
          return pools.length === 0 ? undefined : warmSchemaCache(pools, false);
        });
      });
    });

    this.initializer("active_record.add_watchable_files", async (app) => {
      const path = await app.paths().get("db")!.first();
      this.config.watchableFiles.push(
        resolveTsThenJs(`${path}/schema.ts`),
        `${path}/structure.sql`,
      );
    });

    this.initializer("active_record.clear_active_connections", () => {
      this.config.afterInitialize(() => {
        onLoad("active_record", async (base: typeof Base) => {
          base.connectionHandler.clearActiveConnectionsBang("all");
          await base.connectionHandler.flushIdleConnectionsBang("all");
        });
      });
    });

    this.initializer("active_record.log_runtime", () => {
      onLoad(
        "action_controller",
        (base: typeof ActionController.Base | typeof ActionController.API) => {
          include(base, ControllerRuntime);
        },
      );

      onLoad("active_job", (base: typeof ActiveJobBase) => {
        include(base, JobRuntime);
      });
    });

    this.initializer("active_record.job_checkpoints", () => {
      onLoad("active_job_continuable", (continuable: typeof Continuable) => {
        prepend(continuable, JobCheckpoints);
      });
    });

    this.initializer("active_record.set_filter_attributes", () => {
      onLoad("active_record", (base: typeof Base) => {
        base.filterAttributes = [
          ...base.filterAttributes,
          ...Trails.application!.config.filterParameters,
        ];
      });
    });

    this.initializer("active_record.filter_attributes_as_log_parameters", (app: Application) => {
      new ActiveRecord.FilterAttributeHandler(app).enable();
    });

    this.initializer("active_record.configure_message_verifiers", (app: Application) => {
      ActiveRecord.setMessageVerifiers(app.messageVerifiers());

      const useLegacySignedIdVerifier = (app.config.get("activeRecord") as ActiveRecordConfig)
        .useLegacySignedIdVerifier;
      const legacyOptions: Record<string, unknown> = {
        digest: "SHA256",
        serializer: JSON,
        urlSafe: true,
      };

      if (useLegacySignedIdVerifier === "generateAndVerify") {
        app
          .messageVerifiers()
          .prepend((salt: unknown) => (salt === "active_record/signed_id" ? legacyOptions : null));
      } else if (useLegacySignedIdVerifier === "verify") {
        app
          .messageVerifiers()
          .rotate((salt: unknown) => (salt === "active_record/signed_id" ? legacyOptions : null));
      } else if (useLegacySignedIdVerifier != null && useLegacySignedIdVerifier !== false) {
        throw new ArgumentError(
          `Unrecognized value for config.active_record.use_legacy_signed_id_verifier: ${rbInspect(useLegacySignedIdVerifier)}`,
        );
      }
    });

    this.initializer("active_record.generated_token_verifier", () => {
      this.config.afterInitialize((app: Application) => {
        onLoad("active_record", function (this: typeof ActiveRecord.Base) {
          this.generatedTokenVerifier ??= app.messageVerifier("active_record/token_for");
        });
      });
    });

    this.initializer("active_record_encryption.configuration", async (app) => {
      const credentials = await app.credentials();
      onLoad("active_record_encryption", () => {
        Encryption.configure({
          primaryKey: credentials.dig("active_record_encryption", "primary_key") as string,
          deterministicKey: credentials.dig(
            "active_record_encryption",
            "deterministic_key",
          ) as string,
          keyDerivationSalt: credentials.dig(
            "active_record_encryption",
            "key_derivation_salt",
          ) as string,
          ...this.config.activeRecord.encryption,
        });

        const autoFilteredParameters = new AutoFilteredParameters(app as AutoFilteredParametersApp);
        if (Encryption.config.addToFilterParameters) autoFilteredParameters.enable();
      });

      onLoad("active_record", { runOnce: true }, installEncryptionExtendedQueries);

      onLoad("active_record_fixture_set", () => {
        if (Encryption.config.encryptFixtures) {
          prepend(Fixture, EncryptedFixtures);
        }
      });
    });

    this.initializer("active_record.query_log_tags_config", (app) => {
      this.config.afterInitialize(() => {
        const cfg = app.config.activeRecord;
        if (cfg.queryLogTagsEnabled) {
          ActiveRecord.queryTransformers().push(QueryLogs);
          QueryLogs.taggings = {
            ...QueryLogs.taggings,
            application: TopLevel.Trails!.application!.constructor.name.split("::")[0],
            pid: () => Process.pid.toString(),
            socket: (context) =>
              (context as unknown as QueryLogsContext).connection.pool.dbConfig.socket,
            db_host: (context) =>
              (context as unknown as QueryLogsContext).connection.pool.dbConfig.host,
            database: (context) =>
              (context as unknown as QueryLogsContext).connection.pool.dbConfig.database,
            source_location: () => QueryLogs.querySourceLocation(),
          };
          ActiveRecord.setDisablePreparedStatements(true);

          if (isPresent(cfg.queryLogTags)) {
            QueryLogs.tags = cfg.queryLogTags;
          }

          if (cfg.queryLogTagsFormat) {
            QueryLogs.tagsFormatter = cfg.queryLogTagsFormat;
          }

          if (cfg.cacheQueryLogTags) {
            QueryLogs.cacheQueryLogTags = true;
          }

          if (cfg.queryLogTagsPrependComment) {
            QueryLogs.prependComment = true;
          }
        }
      });
    });

    this.initializer("active_record.unregister_current_scopes_on_unload", (app) => {
      this.config.afterInitialize(() => {
        if (app.config.isReloadingEnabled()) {
          Trails.autoloaders.main.onUnload((_cpath: string, value: unknown, _abspath: string) => {
            if (typeof value === "function" && rbModGt(ActiveRecord.Base, value)) {
              (value as typeof ActiveRecord.Base).setCurrentScope(null);
            }
          });
        }
      });
    });

    this.initializer("active_record.message_pack", async () => {
      let messagePack: Promise<void> | undefined;
      onLoad("message_pack", () => {
        onLoad("active_record", () => {
          messagePack = (async () => {
            const { Extensions } = await import("@blazetrails/activerecord/message-pack");
            Extensions.install(TopLevel.ActiveSupport!.MessagePack!.CacheSerializer);
          })();
        });
      });
      await messagePack;
    });
  }
}
ActiveRecord.ActiveRecord.Railtie = Trailtie;

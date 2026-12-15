import { MessageVerifiers } from "@blazetrails/activesupport";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { Configuration } from "../../lib/application/configuration.js";
import { Trailtie as BaseTrailtie } from "../../lib/trailtie.js";
import { runTrailtieInitializers } from "../support/trailtie-initializers.js";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { Trailtie as I18nTrailtie } from "../../lib/trailties/i18n.js";

beforeEach(() => {
  I18nTrailtie._i18nInited = true;
});

afterEach(() => {
  I18nTrailtie._i18nInited = false;
});
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { useInMemoryDatabaseUrl } from "../support/in-memory-database-url.js";
import { Trailtie, type ActiveRecordConfig } from "../../lib/trailties/active-record.js";
import {
  Base,
  setVerifyForeignKeysForFixtures,
  verifyForeignKeysForFixtures,
} from "@blazetrails/activerecord";
import { Fixture, FixtureSet } from "@blazetrails/activerecord/fixtures";
import { resetLoadHooks, runLoadHooks } from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import { SchemaReflection } from "@blazetrails/activerecord";
import { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";
import { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";
import { Encryption } from "@blazetrails/activerecord/encryption";
import { ExtendedDeterministicUniquenessValidator } from "@blazetrails/activerecord";
import { UniquenessValidator } from "@blazetrails/activerecord";
import { deprecator } from "@blazetrails/activerecord";
import * as ActiveRecord from "@blazetrails/activerecord";
import { Deprecators, EncryptedConfiguration, Executor } from "@blazetrails/activesupport";
import {
  raiseOnAssignToAttrReadonly,
  setRaiseOnAssignToAttrReadonly,
} from "@blazetrails/activerecord";

const credentials = async (dir = "/nonexistent"): Promise<EncryptedConfiguration> => {
  const encrypted = new EncryptedConfiguration({
    configPath: `${dir}/credentials.yml.enc`,
    keyPath: `${dir}/master.key`,
    envKey: "TRAILS_MASTER_KEY",
    raiseIfMissingKey: false,
  });
  await encrypted.config();
  return encrypted;
};

const blogApp = (): {
  config: Configuration;
  deprecators: Deprecators;
  credentials: typeof credentials;
  messageVerifiers(): MessageVerifiers;
  executor: typeof Executor;
  messageVerifier(name: string): MessageVerifier;
} => ({
  executor: class extends Executor {},
  messageVerifier: (name: string) => new MessageVerifier(`secret-${name}`),
  messageVerifiers: (
    (verifiers) => () =>
      verifiers
  )(new MessageVerifiers((salt: unknown) => `secret-${String(salt)}`).rotateDefaults()),
  deprecators: new Deprecators(),
  config: Object.assign(new Configuration(new Pathname("/nonexistent-app")), {
    filterParameters: [],
  }),
  credentials,
});

describe("RailtieTest", () => {
  useInMemoryDatabaseUrl();

  let savedConfig: ActiveRecordConfig;
  let savedTimeZoneAware: boolean;
  let savedTimeZoneAwareTypes: string[];
  let savedUseSchemaCacheDump: boolean;
  let savedCheckSchemaCacheDumpVersion: boolean;
  let savedStrictStrings: boolean;
  let savedDecodeDates: boolean;
  let savedEncryptionSupportUnencryptedData: boolean;
  let savedPartialInserts: boolean;
  let savedRaiseOnAssignToAttrReadonly: boolean;
  let savedExtendQueries: boolean;
  let savedAddToFilterParameters: boolean;
  let savedEncryptFixtures: boolean;

  beforeEach(() => {
    savedConfig = structuredClone(Trailtie.config.get("activeRecord") as ActiveRecordConfig);
    savedTimeZoneAware = Base.timeZoneAwareAttributes;
    savedTimeZoneAwareTypes = [...Base.timeZoneAwareTypes];
    savedUseSchemaCacheDump = SchemaReflection.useSchemaCacheDump;
    savedCheckSchemaCacheDumpVersion = SchemaReflection.checkSchemaCacheDumpVersion;
    savedStrictStrings = SQLite3Adapter.strictStringsByDefault;
    savedDecodeDates = PostgreSQLAdapter.decodeDates;
    savedAddToFilterParameters = Encryption.config.addToFilterParameters;
    savedEncryptionSupportUnencryptedData = Encryption.config.supportUnencryptedData;
    savedPartialInserts = Base.partialInserts;
    savedRaiseOnAssignToAttrReadonly = raiseOnAssignToAttrReadonly();
    savedExtendQueries = Encryption.config.extendQueries;
    savedEncryptFixtures = Encryption.config.encryptFixtures;

    resetLoadHooks();
    runLoadHooks("active_record", Base);
    runLoadHooks("active_record_encryption", Encryption);
    runLoadHooks("active_record_postgresqladapter", PostgreSQLAdapter);
    runLoadHooks("active_record_sqlite3adapter", SQLite3Adapter);
  });

  afterEach(() => {
    Trailtie.config.set("activeRecord", savedConfig);
    Base.timeZoneAwareAttributes = savedTimeZoneAware;
    Base.timeZoneAwareTypes = savedTimeZoneAwareTypes;
    SchemaReflection.useSchemaCacheDump = savedUseSchemaCacheDump;
    SchemaReflection.checkSchemaCacheDumpVersion = savedCheckSchemaCacheDumpVersion;
    SQLite3Adapter.strictStringsByDefault = savedStrictStrings;
    PostgreSQLAdapter.decodeDates = savedDecodeDates;
    Encryption.config.supportUnencryptedData = savedEncryptionSupportUnencryptedData;
    Base.partialInserts = savedPartialInserts;
    setRaiseOnAssignToAttrReadonly(savedRaiseOnAssignToAttrReadonly);
    Encryption.config.addToFilterParameters = savedAddToFilterParameters;
    Encryption.config.extendQueries = savedExtendQueries;
    Encryption.config.encryptFixtures = savedEncryptFixtures;
    setVerifyForeignKeysForFixtures(false);
    if (savedExtendQueries) {
      ExtendedDeterministicUniquenessValidator.installSupport();
    }
  });

  it("ActiveRecord::Railtie is registered in the global subclasses list", () => {
    expect(BaseTrailtie.subclasses()).toContain(Trailtie);
  });

  it("runInitializers registers the ActiveRecord deprecator", async () => {
    const app = blogApp();
    await runTrailtieInitializers(Trailtie, app);
    expect(app.deprecators.get("activeRecord")).toBe(deprecator());
  });

  it("seeds config.activeRecord with the Rails default OrderedOptions block", () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    expect(cfg.useSchemaCacheDump).toBe(true);
    expect(cfg.checkSchemaCacheDumpVersion).toBe(true);
    expect(cfg.maintainTestSchema).toBe(true);
    expect(cfg.hasManyInversing).toBe(false);
    expect(cfg.queryLogTagsEnabled).toBe(false);
    expect(cfg.queryLogTags).toEqual(["application"]);
    expect(cfg.queryLogTagsFormat).toBe("legacy");
    expect(cfg.cacheQueryLogTags).toBe(false);
    expect(cfg.raiseOnAssignToAttrReadonly).toBe(false);
    expect(cfg.belongsToRequiredValidatesForeignKey).toBe(true);
    expect(cfg.generateSecureTokenOn).toBe("create");
    expect(cfg.encryption).toEqual({});
    expect(cfg.queues).toEqual({});
  });

  it("runInitializers enables time_zone_aware_attributes on Base", async () => {
    Base.timeZoneAwareAttributes = false;
    await runTrailtieInitializers(Trailtie, blogApp());
    expect(Base.timeZoneAwareAttributes).toBe(true);
  });

  it("runInitializers adds timestamptz to time_zone_aware_types once the postgresql adapter is loaded", async () => {
    Base.timeZoneAwareTypes = ["datetime", "time"];
    await runTrailtieInitializers(Trailtie, blogApp());
    expect(Base.timeZoneAwareTypes).toContain("timestamptz");
  });

  it("runInitializers copies schema cache flags to SchemaReflection", async () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    cfg.useSchemaCacheDump = false;
    cfg.checkSchemaCacheDumpVersion = false;
    await runTrailtieInitializers(Trailtie, blogApp());
    expect(SchemaReflection.useSchemaCacheDump).toBe(false);
    expect(SchemaReflection.checkSchemaCacheDumpVersion).toBe(false);
  });

  it("runInitializers copies sqlite3 strict strings flag onto SQLite3Adapter", async () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    cfg.sqlite3AdapterStrictStringsByDefault = true;
    const app = blogApp();
    app.config.enableReloading = false;
    await runTrailtieInitializers(Trailtie, app);
    await runLoadHooks("after_initialize", app);
    expect(SQLite3Adapter.strictStringsByDefault).toBe(true);
  });

  it("runInitializers copies postgresql decode_dates flag onto PostgreSQLAdapter", async () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    cfg.postgresqlAdapterDecodeDates = true;
    PostgreSQLAdapter.decodeDates = false;
    const app = blogApp();
    app.config.enableReloading = false;
    await runTrailtieInitializers(Trailtie, app);
    await runLoadHooks("after_initialize", app);
    expect(PostgreSQLAdapter.decodeDates).toBe(true);
  });

  it("does not assign PostgreSQLAdapter.decodeDates when flag is absent (preserves prior value)", async () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    delete cfg.postgresqlAdapterDecodeDates;
    PostgreSQLAdapter.decodeDates = false;
    const app = blogApp();
    app.config.enableReloading = false;
    await runTrailtieInitializers(Trailtie, app);
    await runLoadHooks("after_initialize", app);
    expect(PostgreSQLAdapter.decodeDates).toBe(false);
  });

  it("runInitializers seats the app's active_record/token_for verifier on Base", async () => {
    const saved = Base.generatedTokenVerifier;
    Base.generatedTokenVerifier = null;
    try {
      const app = blogApp();
      const verifier = new MessageVerifier("token-for");
      const names: string[] = [];
      app.messageVerifier = (name: string) => (names.push(name), verifier);
      app.config.enableReloading = false;
      await runTrailtieInitializers(Trailtie, app);
      await runLoadHooks("after_initialize", app);
      expect(Base.generatedTokenVerifier).toBe(verifier);
      expect(names).toEqual(["active_record/token_for"]);
    } finally {
      Base.generatedTokenVerifier = saved;
    }
  });

  it("runInitializers seats the app's message verifiers on ActiveRecord", async () => {
    const saved = ActiveRecord.messageVerifiers();
    try {
      const app = blogApp();
      await runTrailtieInitializers(Trailtie, app);
      expect(ActiveRecord.messageVerifiers()).toBe(app.messageVerifiers());
    } finally {
      ActiveRecord.setMessageVerifiers(saved);
    }
  });

  it("runInitializers forwards config.encryption to Encryption.Configurable", async () => {
    const cfg = Trailtie.config.get("activeRecord") as ActiveRecordConfig;
    cfg.encryption = { supportUnencryptedData: true };
    await runTrailtieInitializers(Trailtie, blogApp());
    expect(Encryption.config.supportUnencryptedData).toBe(true);
  });

  it("runInitializers enables auto filtered parameters when add_to_filter_parameters is set", async () => {
    const app = {
      ...blogApp(),
      deprecators: new Deprecators(),
      config: Object.assign(new Configuration(new Pathname("/nonexistent-app")), {
        filterParameters: [] as Array<string | RegExp>,
      }),
      credentials,
    };
    Encryption.config.addToFilterParameters = true;

    await runTrailtieInitializers(Trailtie, app);
    Encryption.encryptedAttributeWasDeclared(class Person extends Base {}, "name");

    expect(app.config.filterParameters).toContain("person.name");
  });

  it("runInitializers does not enable auto filtered parameters when add_to_filter_parameters is unset", async () => {
    const app = {
      ...blogApp(),
      deprecators: new Deprecators(),
      config: Object.assign(new Configuration(new Pathname("/nonexistent-app")), {
        filterParameters: [] as Array<string | RegExp>,
      }),
      credentials,
    };
    Encryption.config.addToFilterParameters = false;
    vi.spyOn(
      ActiveRecord.FilterAttributeHandler,
      "sensitiveAttributeWasDeclared",
    ).mockImplementation(() => {});

    await runTrailtieInitializers(Trailtie, app);
    Encryption.encryptedAttributeWasDeclared(class Person extends Base {}, "name");

    expect(app.config.filterParameters).toEqual([]);
    vi.restoreAllMocks();
  });

  it("runInitializers installs extended deterministic query support when extend_queries is set", async () => {
    const validateEach = UniquenessValidator.prototype.validateEach;
    Encryption.config.extendQueries = true;

    try {
      await runTrailtieInitializers(Trailtie, blogApp());
      runLoadHooks("active_record", Base);

      expect(UniquenessValidator.prototype.validateEach).not.toBe(validateEach);
    } finally {
      UniquenessValidator.prototype.validateEach = validateEach;
    }
  });

  it("runInitializers does not install extended deterministic query support when extend_queries is unset", async () => {
    const validateEach = UniquenessValidator.prototype.validateEach;
    Encryption.config.extendQueries = false;

    try {
      await runTrailtieInitializers(Trailtie, blogApp());
      runLoadHooks("active_record", Base);

      expect(UniquenessValidator.prototype.validateEach).toBe(validateEach);
    } finally {
      UniquenessValidator.prototype.validateEach = validateEach;
    }
  });

  it("runInitializers applies partial_inserts from config.active_record to Base", async () => {
    Base.partialInserts = true;
    (Trailtie.config.get("activeRecord") as ActiveRecordConfig).partialInserts = false;

    await runTrailtieInitializers(Trailtie, blogApp());
    runLoadHooks("active_record", Base);

    expect(Base.partialInserts).toBe(false);
  });

  it("runInitializers applies every config.active_record key through its ActiveRecord setter", async () => {
    (Trailtie.config.get("activeRecord") as Record<string, unknown>).verifyForeignKeysForFixtures =
      true;

    await runTrailtieInitializers(Trailtie, blogApp());

    expect(verifyForeignKeysForFixtures()).toBe(true);
  });

  it("runInitializers assigns Base.configurations from the database configuration", async () => {
    await runTrailtieInitializers(Trailtie, blogApp());

    expect(Base.configurations().configsFor({ envName: "test" })).not.toEqual([]);
  });

  it("runInitializers surfaces a missing database configuration", async () => {
    setEnv("DATABASE_URL", undefined);
    try {
      await expect(runTrailtieInitializers(Trailtie, blogApp())).rejects.toThrow(
        "Could not load database configuration",
      );
    } finally {
      setEnv("DATABASE_URL", "sqlite3::memory:");
    }
  });

  it("runInitializers does not prepend EncryptedFixtures when encrypt_fixtures is unset", async () => {
    Encryption.config.encryptFixtures = false;
    await runTrailtieInitializers(Trailtie, blogApp());
    runLoadHooks("active_record_fixture_set", FixtureSet);

    expect(isModuleIncluded(Fixture, Encryption.EncryptedFixtures)).toBe(false);
  });

  it("runInitializers prepends EncryptedFixtures when encrypt_fixtures is set", async () => {
    Encryption.config.encryptFixtures = true;
    await runTrailtieInitializers(Trailtie, blogApp());
    runLoadHooks("active_record_fixture_set", FixtureSet);

    expect(isModuleIncluded(Fixture, Encryption.EncryptedFixtures)).toBe(true);
  });

  it("seats dbRuntime to null on a fresh controller", async () => {
    await runTrailtieInitializers(Trailtie, blogApp());
    runLoadHooks("action_controller", ActionController.Base);
    class SeatController extends ActionController.Base {}

    const controller = new SeatController() as SeatController & { dbRuntime: number | null };
    expect(controller.dbRuntime).toBe(null);
  });

  it("runInitializers installs the executor hooks that open an async query session", async () => {
    await runTrailtieInitializers(Trailtie, blogApp());

    expect(() => Base.asynchronousQueriesTracker().currentSession).toThrow(
      "Can't perform asynchronous queries without a query session",
    );

    await Executor.wrap(() => {
      expect(Base.asynchronousQueriesTracker().currentSession.isActive()).toBe(true);
    });

    expect(() => Base.asynchronousQueriesTracker().currentSession).toThrow(
      "Can't perform asynchronous queries without a query session",
    );
  });
});

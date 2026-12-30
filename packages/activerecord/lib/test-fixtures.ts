import { Dir } from "@blazetrails/ruby-compat/dir";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjClassname, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEql } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import {
  Concern,
  Notifications,
  classAttribute,
  extend,
  indexBy,
  isBlank,
  runLoadHooks,
  stringifyKeys,
  type NotificationSubscriber,
} from "@blazetrails/activesupport";
import { FixtureSet } from "./fixtures.js";
import { File as FixtureFile } from "./fixture-set/file.js";
import { Base } from "./base.js";
import type { ConnectionPool } from "./connection-adapters/abstract/connection-pool.js";
import type { PoolConfig } from "./connection-adapters/pool-config.js";
import { writingRole } from "./active-record.js";

interface TestFixturesClassHost {
  name: string;
  fixturePaths: string[];
  fileFixturePath?: unknown;
  fixtureTableNames: string[];
  fixtureClassNames: Record<string, unknown>;
  fixtureSets: Record<string, string>;
  databaseTransactionsConfig: Record<string, boolean>;
  /** @internal */
  _usesTransaction?: string[];
}

export const ClassMethods = {
  skipTransactionalTestsForDatabase(this: TestFixturesClassHost, databaseName: string): void {
    ClassMethods.useTransactionalTestsForDatabase.call(this, databaseName, false);
  },

  useTransactionalTestsForDatabase(
    this: TestFixturesClassHost,
    databaseName: string,
    enabled = true,
  ): void {
    this.databaseTransactionsConfig = {
      ...this.databaseTransactionsConfig,
      [databaseName]: enabled,
    };
  },

  setFixtureClass(this: TestFixturesClassHost, classNames: Record<string, unknown> = {}): void {
    this.fixtureClassNames = { ...this.fixtureClassNames, ...stringifyKeys(classNames) };
  },

  fixtures(this: TestFixturesClassHost, ...fixtureSetNames: unknown[]): void {
    if (fixtureSetNames[0] === ":all") {
      if (isBlank(this.fixturePaths))
        throw new StandardError(
          `No fixture path found. Please set \`${this.name}.fixture_paths\`.`,
        );
      fixtureSetNames = [
        ...new Set(
          this.fixturePaths.flatMap((path) => {
            let names = [
              ...new Set([
                ...Dir.glob(RubyFile.join(path, "{**,*}/*.{yml}")),
                ...FixtureFile.modules().filter((f) =>
                  RubyFile.fnmatch(
                    RubyFile.join(path, "{**,*}/*.{ts}"),
                    f,
                    RubyFile.FNM_EXTGLOB | RubyFile.FNM_PATHNAME,
                  ),
                ),
              ]),
            ];
            if (this.fileFixturePath)
              names = names.filter((f) => !f.startsWith(rbObjAsString(this.fileFixturePath)));
            return names.map((f) =>
              f.slice(rbObjAsString(path).length, -RubyFile.extname(f).length).replace(/^\//, ""),
            );
          }),
        ),
      ];
    } else {
      fixtureSetNames = fixtureSetNames.flat(Infinity).map((n) => String(n));
    }

    this.fixtureTableNames = [
      ...new Set([...this.fixtureTableNames, ...(fixtureSetNames as string[])]),
    ].sort();
    ClassMethods.setupFixtureAccessors.call(this, fixtureSetNames as string[]);
  },

  setupFixtureAccessors(
    this: TestFixturesClassHost,
    fixtureSetNames: string | string[] | null = null,
  ): void {
    fixtureSetNames = [fixtureSetNames ?? this.fixtureTableNames].flat();
    if (fixtureSetNames.length !== 0) {
      this.fixtureSets = { ...this.fixtureSets };
      for (let fsName of fixtureSetNames) {
        const name = isSymbol(fsName) ? symbolToS(fsName) : fsName;
        let key = name.includes("/") ? name.replaceAll("/", "_") : fsName;
        if (isSymbol(key)) key = symbolToS(key);
        if (isSymbol(fsName)) fsName = symbolToS(fsName);
        this.fixtureSets[key] = fsName;
      }
    }
  },

  usesTransaction(this: TestFixturesClassHost, ...methods: unknown[]): void {
    if (!Object.hasOwn(this, "_usesTransaction")) this._usesTransaction = [];
    this._usesTransaction!.push(...methods.map((m) => String(m)));
  },

  isUsesTransaction(this: TestFixturesClassHost, method: unknown): boolean {
    if (!Object.hasOwn(this, "_usesTransaction")) this._usesTransaction = [];
    return this._usesTransaction!.includes(String(method));
  },
};

type BaseClass = typeof Base;

export type FixtureSetAccessor<T, L extends string = string> = {
  (fixtureName: L, forceReload?: true | ":reload"): T | Promise<T>;
  (...fixtureNames: string extends L ? unknown[] : (L | true | ":reload")[]): Array<T | Promise<T>>;
};

const alreadyLoadedFixtures = new Map<unknown[], Hash<string, FixtureSet>>();

export interface TestFixtures {
  fixtureTableNames: string[];
  fixtureClassNames: Record<string, BaseClass | string | null>;
  fixtureSets: Record<string, string>;
  databaseTransactionsConfig: Record<string, boolean>;
  useTransactionalTests: boolean;
  useInstantiatedFixtures: boolean | string;
  preLoadedFixtures: boolean;
  lockThreads: boolean;
  /** @internal */
  _fixtureCache: Record<string, Record<string, unknown>>;
  /** @internal */
  _fixtureCacheKey: unknown[];
  /** @internal */
  _fixtureConnectionPools: ConnectionPool[];
  /** @internal */
  _connectionSubscriber: NotificationSubscriber | null;
  /** @internal */
  _savedPoolConfigs: Hash<string, Map<string | number, Record<string, PoolConfig>>>;
  /** @internal */
  _loadedFixtures: Hash<string, FixtureSet>;
  /** @internal */
  _asyncQueriesSession: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  pendingPins: Promise<void>[];
  beforeSetup: OmitThisParameter<typeof beforeSetup>;
  afterTeardown: OmitThisParameter<typeof afterTeardown>;
  fixture: OmitThisParameter<typeof fixture>;
  isRunInTransaction: OmitThisParameter<typeof isRunInTransaction>;
  setupFixtures: OmitThisParameter<typeof setupFixtures>;
  teardownFixtures: OmitThisParameter<typeof teardownFixtures>;
  setupAsynchronousQueriesSession: OmitThisParameter<typeof setupAsynchronousQueriesSession>;
  teardownAsynchronousQueriesSession: OmitThisParameter<typeof teardownAsynchronousQueriesSession>;
  invalidateAlreadyLoadedFixtures: OmitThisParameter<typeof invalidateAlreadyLoadedFixtures>;
  isTransactionalTestsForPool: OmitThisParameter<typeof isTransactionalTestsForPool>;
  setupTransactionalFixtures: OmitThisParameter<typeof setupTransactionalFixtures>;
  teardownTransactionalFixtures: OmitThisParameter<typeof teardownTransactionalFixtures>;
  setupSharedConnectionPool: OmitThisParameter<typeof setupSharedConnectionPool>;
  teardownSharedConnectionPool: OmitThisParameter<typeof teardownSharedConnectionPool>;
  loadFixtures: OmitThisParameter<typeof loadFixtures>;
  instantiateFixtures: OmitThisParameter<typeof instantiateFixtures>;
  isLoadInstances: OmitThisParameter<typeof isLoadInstances>;
  methodMissing: OmitThisParameter<typeof methodMissing>;
  respondToMissing: OmitThisParameter<typeof respondToMissing>;
  activeRecordFixture: OmitThisParameter<typeof activeRecordFixture>;
  accessFixture: OmitThisParameter<typeof accessFixture>;
}

async function beforeSetup(this: TestFixtures): Promise<void> {
  await this.setupFixtures();
  await rbCallSuper(this, beforeSetup);
}

async function afterTeardown(this: TestFixtures): Promise<void> {
  try {
    await rbCallSuper(this, afterTeardown);
  } finally {
    await this.teardownFixtures();
  }
}

function fixture(this: TestFixtures, fixtureSetName: string, ...fixtureNames: unknown[]): unknown {
  return this.activeRecordFixture(fixtureSetName, ...fixtureNames);
}

/** @internal */
function isRunInTransaction(this: TestCase): boolean {
  const hasExplicitConfig = Object.values(this.databaseTransactionsConfig).some(
    (enabled) => enabled,
  );
  return (
    (this.useTransactionalTests || hasExplicitConfig) &&
    !(this.constructor as TestCaseClass).isUsesTransaction(this.name)
  );
}

/** @internal */
async function setupFixtures(this: TestFixtures, config: typeof Base = Base): Promise<void> {
  if (this.preLoadedFixtures && !this.useTransactionalTests) {
    throw new RuntimeError("pre_loaded_fixtures requires use_transactional_tests");
  }

  this._fixtureCache = {};
  this._fixtureCacheKey = [
    [...(this.constructor as TestCaseClass).fixtureTableNames],
    [...(this.constructor as TestCaseClass).fixturePaths],
    { ...(this.constructor as TestCaseClass).fixtureClassNames },
  ];
  this._fixtureConnectionPools = [];
  this._connectionSubscriber = null;
  this.pendingPins = [];
  this._savedPoolConfigs = new Hash((hash, key) => {
    const value = new Map();
    hash.set(key, value);
    return value;
  });

  if (this.isRunInTransaction()) {
    const cacheKey = [...alreadyLoadedFixtures.keys()].find((key) =>
      rbEql(key, this._fixtureCacheKey),
    );
    this._loadedFixtures = alreadyLoadedFixtures.get(cacheKey!)!;
    if (!this._loadedFixtures) {
      alreadyLoadedFixtures.clear();
      this._loadedFixtures = await this.loadFixtures(config);
      alreadyLoadedFixtures.set(this._fixtureCacheKey, this._loadedFixtures);
    }

    await this.setupTransactionalFixtures();
  } else {
    FixtureSet.resetCache();
    this.invalidateAlreadyLoadedFixtures();
    this._loadedFixtures = await this.loadFixtures(config);
  }
  this.setupAsynchronousQueriesSession();

  if (this.useInstantiatedFixtures != null && this.useInstantiatedFixtures !== false) {
    await this.instantiateFixtures();
  }
}

/** @internal */
async function teardownFixtures(this: TestFixtures): Promise<void> {
  await this.teardownAsynchronousQueriesSession();

  if (this.isRunInTransaction()) {
    await this.teardownTransactionalFixtures();
  } else {
    FixtureSet.resetCache();
    this.invalidateAlreadyLoadedFixtures();
  }

  Base.connectionHandler.clearActiveConnectionsBang("all");
}

/** @internal */
function setupAsynchronousQueriesSession(this: TestFixtures): void {
  this._asyncQueriesSession = Base.asynchronousQueriesTracker().startSession();
}

/** @internal */
async function teardownAsynchronousQueriesSession(this: TestFixtures): Promise<void> {
  if (this._asyncQueriesSession) await Base.asynchronousQueriesTracker().finalizeSession(true);
}

/** @internal */
function invalidateAlreadyLoadedFixtures(this: TestFixtures): void {
  alreadyLoadedFixtures.clear();
}

/** @internal */
function isTransactionalTestsForPool(this: TestFixtures, pool: ConnectionPool): boolean {
  const name = pool.dbConfig.name;
  return Object.hasOwn(this.databaseTransactionsConfig, name)
    ? this.databaseTransactionsConfig[name]
    : this.useTransactionalTests;
}

/** @internal */
async function setupTransactionalFixtures(this: TestFixtures): Promise<void> {
  this.setupSharedConnectionPool();

  this._fixtureConnectionPools = Base.connectionHandler.connectionPoolList("writing");

  this._fixtureConnectionPools = this._fixtureConnectionPools.filter((pool) =>
    this.isTransactionalTestsForPool(pool),
  );

  for (const pool of this._fixtureConnectionPools) {
    await pool.pinConnectionBang(this.lockThreads);
    await pool.leaseConnection();
  }

  this._connectionSubscriber = Notifications.subscribe("!connection.active_record", (event) => {
    const payload = event.payload as { connection_name?: string; shard?: string | number };
    const connectionName = "connection_name" in payload ? payload.connection_name : undefined;
    const shard = "shard" in payload ? payload.shard : undefined;

    if (connectionName != null) {
      const pool = Base.connectionHandler.retrieveConnectionPool(connectionName, { shard });
      if (pool) {
        this.setupSharedConnectionPool();

        if (
          !this._fixtureConnectionPools.includes(pool) &&
          this.isTransactionalTestsForPool(pool)
        ) {
          this._fixtureConnectionPools.push(pool);
          deferConnectionPoolPin.call(this, pool);
        }
      }
    }
  });
}

/** @internal */
async function teardownTransactionalFixtures(this: TestFixtures): Promise<void> {
  if (this._connectionSubscriber) Notifications.unsubscribe(this._connectionSubscriber);

  const pinFailure = await settlePendingPins.call(this);
  const unpinned: boolean[] = [];
  for (const pool of this._fixtureConnectionPools) unpinned.push(await pool.unpinConnectionBang());
  if (!unpinned.every(Boolean)) {
    alreadyLoadedFixtures.clear();
  }
  this._fixtureConnectionPools = [];
  await this.teardownSharedConnectionPool();
  if (pinFailure) throw pinFailure.reason;
}

/** @internal */
function setupSharedConnectionPool(this: TestFixtures): void {
  const handler = Base.connectionHandler;

  for (const name of handler.connectionPoolNames()) {
    const poolManager = handler["_connectionNameToPoolManager"].get(name)!;
    for (const shardName of poolManager.shardNames) {
      const writingPoolConfig = poolManager.getPoolConfig(writingRole(), shardName);
      const savedShards = this._savedPoolConfigs.get(name)!;
      if (!savedShards.has(shardName)) savedShards.set(shardName, {});
      for (const role of poolManager.roleNames) {
        const poolConfig = poolManager.getPoolConfig(role, shardName);
        if (!poolConfig) continue;
        if (poolConfig === writingPoolConfig) continue;

        savedShards.get(shardName)![role] = poolConfig;
        poolManager.setPoolConfig(role, shardName, writingPoolConfig!);
      }
    }
  }
}

/** @internal */
async function teardownSharedConnectionPool(this: TestFixtures): Promise<void> {
  const handler = Base.connectionHandler;
  const removedPoolConfigs: PoolConfig[] = [];
  const poolManagers = handler["connectionNameToPoolManager"]();

  for (const [name, shards] of this._savedPoolConfigs) {
    const poolManager = poolManagers.get(name)!;
    for (const [shardName, roles] of shards) {
      for (const [role, poolConfig] of Object.entries(roles)) {
        if (poolManager.getPoolConfig(role, shardName)) {
          poolManager.setPoolConfig(role, shardName, poolConfig);
        } else {
          removedPoolConfigs.push(poolConfig);
        }
      }
    }
  }

  this._savedPoolConfigs.clear();

  const remainingPoolConfigs = poolManagers
    .values()
    .flatMap((poolManager) => poolManager.poolConfigs());
  for (const poolConfig of new Set(removedPoolConfigs.filter((c) => c != null))) {
    if (!remainingPoolConfigs.includes(poolConfig)) await poolConfig.disconnectBang();
  }
}

/** @internal */
async function loadFixtures(
  this: TestFixtures,
  config: typeof Base,
): Promise<Hash<string, FixtureSet>> {
  return indexBy(
    await FixtureSet.createFixtures(
      (this.constructor as TestCaseClass).fixturePaths,
      (this.constructor as TestCaseClass).fixtureTableNames,
      (this.constructor as TestCaseClass).fixtureClassNames,
      config,
    ),
    (fixtureSet) => fixtureSet.name,
  );
}

/** @internal */
async function instantiateFixtures(this: TestFixtures): Promise<void> {
  if (this.preLoadedFixtures) {
    if (Object.keys(FixtureSet.allLoadedFixtures).length === 0)
      throw new RuntimeError("Load fixtures before instantiating them.");
    await FixtureSet.instantiateAllLoadedFixtures(this, this.isLoadInstances());
  } else {
    if (this._loadedFixtures == null)
      throw new RuntimeError("Load fixtures before instantiating them.");
    for (const fixtureSet of this._loadedFixtures.values()) {
      await FixtureSet.instantiateFixtures(this, fixtureSet, this.isLoadInstances());
    }
  }
}

/** @internal */
function isLoadInstances(this: TestFixtures): boolean {
  return this.useInstantiatedFixtures !== ":no_instances";
}

function methodMissing(this: TestFixtures, method: string, ...args: unknown[]): unknown {
  if (Object.hasOwn(this.fixtureSets, method)) {
    return this.activeRecordFixture(method, ...args);
  } else {
    throw new NoMethodError(
      `undefined method '${method}' for an instance of ${rbObjClassname(this)}`,
      method,
      args,
      false,
      { receiver: this },
    );
  }
}

function respondToMissing(
  this: TestFixtures,
  method: string,
  includePrivate: boolean = false,
): boolean {
  if (Object.hasOwn(this.fixtureSets, method)) {
    return true;
  } else {
    return false;
  }
}

/** @internal */
function activeRecordFixture(
  this: TestFixtures,
  fixtureSetName: string,
  ...fixtureNames: unknown[]
): unknown {
  const fsName = this.fixtureSets[fixtureSetName];
  if (fsName) {
    return this.accessFixture(fsName, ...fixtureNames);
  } else {
    throw new StandardError(`No fixture set named ':${fixtureSetName}'`);
  }
}

/** @internal */
function accessFixture(this: TestFixtures, fsName: string, ...fixtureNames: unknown[]): unknown {
  const forceReload =
    fixtureNames.at(-1) === true || fixtureNames.at(-1) === ":reload"
      ? fixtureNames.pop()
      : undefined;
  const returnSingleRecord = fixtureNames.length === 1;

  if (fixtureNames.length === 0)
    fixtureNames = Object.keys(this._loadedFixtures.get(fsName)!.fixtures);
  this._fixtureCache[fsName] ??= {};

  const instances = fixtureNames.map((name) => {
    let fName = name as string;
    if (isSymbol(fName)) fName = symbolToS(fName);
    if (forceReload) delete this._fixtureCache[fsName][fName];

    const loaded = this._loadedFixtures.get(fsName)!.fixtures[fName];
    if (loaded) {
      return (this._fixtureCache[fsName][fName] ??= loaded
        .find()
        .then((record: unknown) => (this._fixtureCache[fsName][fName] = record)));
    } else {
      throw new StandardError(`No fixture named '${fName}' found for fixture set '${fsName}'`);
    }
  });

  return returnSingleRecord ? instances[0] : instances;
}

export const TestFixtures = {
  beforeSetup,
  afterTeardown,
  fixture,
  isRunInTransaction,
  setupFixtures,
  teardownFixtures,
  setupAsynchronousQueriesSession,
  teardownAsynchronousQueriesSession,
  invalidateAlreadyLoadedFixtures,
  isTransactionalTestsForPool,
  setupTransactionalFixtures,
  teardownTransactionalFixtures,
  setupSharedConnectionPool,
  teardownSharedConnectionPool,
  loadFixtures,
  instantiateFixtures,
  isLoadInstances,
  methodMissing,
  respondToMissing,
  activeRecordFixture,
  accessFixture,
};
Object.defineProperty(TestFixtures, "ClassMethods", { value: ClassMethods });
extend(TestFixtures, Concern);

Concern.included.call(TestFixtures, null, function (this: TestCaseClass) {
  classAttribute.call(this, "fixturePaths", { instanceWriter: false, default: [] });
  classAttribute.call(this, "fixtureTableNames", { default: [] });
  classAttribute.call(this, "fixtureClassNames", { default: {} });
  classAttribute.call(this, "useTransactionalTests", { default: true });
  classAttribute.call(this, "useInstantiatedFixtures", { default: false });
  classAttribute.call(this, "preLoadedFixtures", { default: false });
  classAttribute.call(this, "lockThreads", { default: true });
  classAttribute.call(this, "fixtureSets", { default: {} });
  classAttribute.call(this, "databaseTransactionsConfig", { default: {} });

  runLoadHooks("active_record_fixtures", this);

  Object.setPrototypeOf(
    this.prototype,
    new Proxy(Object.create(Object.getPrototypeOf(this.prototype) as object) as object, {
      get(target, prop, receiver: TestFixtures) {
        const value = Reflect.get(target, prop, receiver);
        if (
          value !== undefined ||
          typeof prop === "symbol" ||
          prop.startsWith("_") ||
          Reflect.has(target, prop)
        ) {
          return value;
        }
        if (receiver.respondToMissing(prop) || respondToMissing.call(receiver, prop)) {
          return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
        }
        return value;
      },
    }),
  );
});

function deferConnectionPoolPin(this: TestFixtures, pool: ConnectionPool): void {
  this.pendingPins.push(
    pool.leaseConnection().then((connection) =>
      connection.lock.synchronize(async () => {
        await pool.pinConnectionBang(this.lockThreads);
        await pool.leaseConnection();
      }),
    ),
  );
}

async function settlePendingPins(this: TestFixtures): Promise<PromiseRejectedResult | undefined> {
  const pinResults = await Promise.allSettled(this.pendingPins);
  this.pendingPins = [];
  return pinResults.find((r): r is PromiseRejectedResult => r.status === "rejected");
}

type TestCaseClass = (abstract new (...args: never) => unknown) &
  Omit<TestFixturesClassHost, "fixtureClassNames"> &
  typeof ClassMethods & {
    prototype: object;
    useTransactionalTests: boolean;
    fixtureClassNames: TestFixtures["fixtureClassNames"];
  };
type TestCase = TestFixtures & { name: string };

import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { aryDelete, aryDeleteIf } from "@blazetrails/ruby-compat/array";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { isMonOwned, synchronize } from "@blazetrails/ruby-compat/monitor";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { count, sortBy } from "@blazetrails/ruby-compat/enumerable";
import {
  rbDefineInspectCustom,
  rbInspect,
  rbModName,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadPoolExecutor } from "@blazetrails/ruby-compat/thread-pool-executor";
import { prepend } from "@blazetrails/ruby-compat/include";
import { ActiveSupport, IsolatedExecutionState, Monitor } from "@blazetrails/activesupport";
import { NoMethodError } from "@blazetrails/activemodel";
import {
  asyncQueryExecutor,
  defaultTransactionIsolationLevel,
  globalThreadPoolAsyncQueryExecutor,
  lazilyLoadSchemaCache,
} from "../../active-record.js";
import { Executor } from "@blazetrails/activesupport";
import type { AbstractAdapter as DatabaseAdapter } from "../abstract-adapter.js";
import { ActiveRecord, ConnectionAdapters } from "../../namespaces.js";
import type { HashConfig } from "../../database-configurations/hash-config.js";
import type { PoolConfig } from "../pool-config.js";
import type { ConnectionDescriptor } from "./connection-handler.js";
import {
  ConnectionNotEstablished,
  ConnectionTimeoutError,
  ExclusiveConnectionTimeoutError,
  TransactionIsolationError,
} from "../../errors.js";
import { SchemaReflection, BoundSchemaReflection } from "../schema-cache.js";
import { Reaper, type ReapablePool } from "./connection-pool/reaper.js";
import { ConnectionLeasingQueue } from "./connection-pool/queue.js";
import { ConnectionPoolConfiguration, DEFAULT_SIZE, QueryCacheRegistry } from "./query-cache.js";
import { SchemaMigration } from "../../schema-migration.js";
import { InternalMetadata } from "../../internal-metadata.js";
import { MigrationContext, Migrator } from "../../migration.js";

export class NullConfig {
  [key: string]: null | undefined;

  get schemaCache(): null {
    return null;
  }
}

const NULL_CONFIG = new NullConfig();

export class NullPool {
  static readonly NullConfig = NullConfig;
  static readonly NULL_CONFIG = NULL_CONFIG;

  private readonly _monitor = new Monitor();
  private _serverVersion: unknown = null;
  private _serverVersionFetcher: DatabaseAdapter | null = null;
  private _schemaReflection: SchemaReflection | null = null;

  declare readonly role: never;
  declare readonly shard: never;

  declare readonly schemaMigration: never;
  declare readonly internalMetadata: never;

  declare readonly withConnection: never;

  serverVersion(connection: DatabaseAdapter): unknown {
    if (this._serverVersion != null) return this._serverVersion;
    if (this._serverVersionFetcher !== null && isMonOwned.call(this._serverVersionFetcher.lock)) {
      return connection.getDatabaseVersion?.();
    }
    return this._monitor.synchronize(async () => {
      this._serverVersionFetcher = connection;
      try {
        this._serverVersion ??= await connection.getDatabaseVersion?.();
      } finally {
        this._serverVersionFetcher = null;
      }
      return this._serverVersion;
    });
  }

  get schemaReflection(): SchemaReflection {
    if (!this._schemaReflection) {
      this._schemaReflection = new SchemaReflection(null);
    }
    return this._schemaReflection;
  }

  get schemaCache(): null {
    return null;
  }

  get queryCache(): null {
    return null;
  }

  get connectionDescriptor(): undefined {
    return undefined;
  }

  checkin(_: DatabaseAdapter): void {}

  remove(_: DatabaseAdapter): void {}

  get asyncExecutor(): null {
    return null;
  }

  get dbConfig(): NullConfig {
    return NULL_CONFIG;
  }

  get dirtiesQueryCache(): boolean {
    return true;
  }

  get poolTransactionIsolationLevel(): string | null {
    return null;
  }

  set poolTransactionIsolationLevel(_isolationLevel: string | null) {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError("This method should never be called");
  }
}

Object.setPrototypeOf(
  NullPool.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(NullPool.prototype) as object) as object, {
    get(target, prop, receiver) {
      if (
        typeof prop === "symbol" ||
        prop in target ||
        receiver === NullPool.prototype ||
        KERNEL_METHODS.has(prop) ||
        PROTOCOL_PROBES.has(prop)
      ) {
        return Reflect.get(target, prop, receiver);
      }
      throw new NoMethodError(
        `undefined method '${prop}' for an instance of ActiveRecord::ConnectionAdapters::NullPool`,
      );
    },
  }),
);

export class WeakThreadKeyMap<V> {
  private _map = new Map<Thread | Fiber, V>();

  clear(): void {
    this._map.clear();
  }

  get(key: Thread | Fiber): V | undefined {
    return this._map.get(key);
  }

  set(key: Thread | Fiber, value: V): void {
    for (const thread of [...this._map.keys()]) {
      if (!thread?.isAlive()) this._map.delete(thread);
    }
    this._map.set(key, value);
  }
}

export class Lease {
  connection: DatabaseAdapter | Promise<DatabaseAdapter> | null = null;
  sticky: boolean | null = null;

  release(): DatabaseAdapter | null {
    const conn = this.connection;
    if (conn instanceof Promise) return null;
    this.connection = null;
    this.sticky = null;
    return conn;
  }

  clear(connection: DatabaseAdapter): boolean {
    if (this.connection === connection) {
      this.connection = null;
      this.sticky = null;
      return true;
    }
    return false;
  }
}

const leaseHolds = new WeakMap<Lease, { holders: number; release: boolean }>();

export class LeaseRegistry extends WeakThreadKeyMap<Lease> {
  override get(context: Thread | Fiber): Lease {
    let lease = super.get(context);
    if (!lease) this.set(context, (lease = new Lease()));
    return lease;
  }
}

export class ExecutorHooks {
  static run(): Promise<void> | undefined {
    const pools = ActiveRecord.Base.connectionHandler
      .connectionPoolList("all")
      .filter((pool) => (pool.schemaReflection._cache?.size ?? 0) > 0 && !pool.isConnected());
    if (pools.length === 0) return undefined;
    return (async () => {
      for (const pool of pools) {
        await pool.withConnection((connection) => connection.verifyBang());
      }
    })();
  }

  static complete(): void {
    ActiveRecord.Base.connectionHandler.eachConnectionPool((pool) => {
      const connection = pool.isActiveConnection();
      if (connection) {
        const txn =
          connection.currentTransaction?.() ?? connection.transactionManager?.currentTransaction;
        if (txn && (txn.closed || !txn.joinable)) {
          pool.releaseConnection();
        }
      }
    });
  }
}

export class ConnectionPool implements ReapablePool {
  static readonly WeakThreadKeyMap = WeakThreadKeyMap;

  readonly poolConfig: PoolConfig;
  readonly dbConfig: HashConfig;
  readonly role: string;
  readonly shard: string | number;
  readonly maxConnections: number | null;
  readonly minConnections: number;
  readonly maxAge: number;
  readonly keepalive: number | null;
  readonly reaper: Reaper;
  readonly asyncExecutor: ThreadPoolExecutor | null;

  automaticReconnect = true;
  checkoutTimeout: number;

  private _connections: DatabaseAdapter[] | null = [];
  private _nowConnecting = 0;
  private _maintaining = 0;
  private _threadsBlockingNewConnections = 0;
  private _available: ConnectionLeasingQueue | null;
  private _leases: LeaseRegistry | null = new LeaseRegistry();
  private _idleTimeout: number | null;
  private _pendingCloseDrains = new Set<Promise<void>>();
  private _pinnedConnection: DatabaseAdapter | null = null;
  private _pinnedConnectionsDepth = 0;
  private _reaperLock: Monitor;
  private _activated: boolean;
  private _originalContext: Thread | Fiber;

  static installExecutorHooks(
    executor: { registerHook(hooks: typeof ExecutorHooks): void } = Executor,
  ): void {
    executor.registerHook(ExecutorHooks);
  }

  get size(): number | null {
    return this.maxConnections;
  }

  get schemaReflection(): SchemaReflection {
    return this.poolConfig.schemaReflection;
  }

  set schemaReflection(value: SchemaReflection) {
    this.poolConfig.schemaReflection = value;
    this._boundSchemaCache = undefined;
  }

  serverVersion(connection: DatabaseAdapter): unknown {
    return this.poolConfig.serverVersion(connection);
  }

  private _boundSchemaCache?: BoundSchemaReflection;
  declare private _queryCacheVersion: AtomicFixnum;
  declare private _threadQueryCaches: QueryCacheRegistry;
  declare private _queryCacheMaxSize: number | null;

  /** @inlinedFrom ActiveRecord::ConnectionAdapters::QueryCache::ConnectionPoolConfiguration#initialize rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract/query_cache.rb:133-146 */
  constructor(poolConfig: PoolConfig) {
    this.poolConfig = poolConfig;
    this.dbConfig = poolConfig.dbConfig;
    this.role = poolConfig.role;
    this.shard = poolConfig.shard;

    this.checkoutTimeout = this.dbConfig.checkoutTimeout;
    this._idleTimeout = this.dbConfig.idleTimeout;
    this.maxConnections = this.dbConfig.maxConnections;
    this.minConnections = this.dbConfig.minConnections;
    this.maxAge = this.dbConfig.maxAge;
    this.keepalive = this.dbConfig.keepalive;

    this._available = new ConnectionLeasingQueue(this);

    this.asyncExecutor = this.buildAsyncExecutor();

    this._activated = false;
    this._originalContext = IsolatedExecutionState.context();

    this._reaperLock = new Monitor();

    this.reaper = new Reaper(this, this.dbConfig.reapingFrequency);
    this.reaper.run();

    this._queryCacheVersion = new AtomicFixnum();
    this._threadQueryCaches = new QueryCacheRegistry();
    const queryCache = this.dbConfig?.queryCache;
    if (queryCache === 0 || queryCache === false) {
      this._queryCacheMaxSize = null;
    } else if (typeof queryCache === "number") {
      this._queryCacheMaxSize = queryCache;
    } else if (queryCache == null) {
      this._queryCacheMaxSize = DEFAULT_SIZE;
    } else {
      this._queryCacheMaxSize = null;
    }
  }

  get schemaCache(): BoundSchemaReflection {
    return (this._boundSchemaCache ||= new BoundSchemaReflection(this.schemaReflection, this));
  }

  get migrationContext(): MigrationContext {
    return new MigrationContext(this.migrationsPaths, this.schemaMigration, this.internalMetadata);
  }

  get migrationsPaths(): string | string[] {
    const migrationsPaths = this.dbConfig.migrationsPaths;
    return rtest(migrationsPaths) ? migrationsPaths : Migrator.migrationsPaths;
  }

  get schemaMigration(): SchemaMigration {
    return new SchemaMigration(this);
  }

  get internalMetadata(): InternalMetadata {
    return new InternalMetadata(this);
  }

  activate(): void {
    this._activated = true;
  }

  isActivated(): boolean {
    return this._activated;
  }

  async leaseConnection(): Promise<DatabaseAdapter> {
    const lease = this.connectionLease();
    lease.connection ||= this.checkout();
    const checkout = lease.connection;
    if (!(checkout instanceof Promise)) {
      lease.sticky = true;
      return checkout;
    }
    let hold = leaseHolds.get(lease);
    if (!hold) leaseHolds.set(lease, (hold = { holders: 0, release: false }));
    hold.holders++;
    try {
      const connection = await checkout;
      if (lease.connection === checkout) lease.connection = connection;
      lease.sticky = true;
      return connection;
    } catch (error) {
      if (lease.connection === checkout) lease.connection = null;
      throw error;
    } finally {
      if (--hold.holders === 0) {
        if (leaseHolds.get(lease) === hold) leaseHolds.delete(lease);
        if (hold.release && !lease.sticky) this.releaseConnection(lease);
      }
    }
  }

  isPermanentLease(): boolean {
    return this.connectionLease().sticky === null;
  }

  /** @inventedArm if — PERMANENT */
  async pinConnectionBang(lockThread = false): Promise<void> {
    const connection =
      this._pinnedConnection ||
      (await this.connectionLease()?.connection) ||
      (await this.checkout());
    if (this._pinnedConnection != null && this._pinnedConnection !== connection) {
      this.checkin(connection);
    }
    this._pinnedConnection ||= connection;
    this._pinnedConnectionsDepth += 1;

    if (!this._connections!.includes(this._pinnedConnection)) {
      this._connections!.push(this._pinnedConnection);
    }

    if (lockThread) this._pinnedConnection.setLockThread(IsolatedExecutionState.context());
    this._pinnedConnection.pinned = true;
    const pinnedConnection = this._pinnedConnection;
    await pinnedConnection.verifyBang();
    await pinnedConnection.beginTransaction({ joinable: false, _lazy: false });
  }

  async unpinConnectionBang(): Promise<boolean> {
    if (!this._pinnedConnection) {
      throw new RuntimeError(`There isn't a pinned connection ${this.inspect()}`);
    }

    let clean = true;
    await this._pinnedConnection.lock.synchronize(async () => {
      this._pinnedConnectionsDepth -= 1;
      const connection = this._pinnedConnection!;
      if (this._pinnedConnectionsDepth === 0) this._pinnedConnection = null;

      if (connection.isTransactionOpen()) {
        await connection.rollbackTransaction();
      } else {
        clean = false;
        await connection.resetBang();
      }

      if (this._pinnedConnection == null) {
        connection.pinned = false;
        connection.stealBang();
        connection.lock = new Monitor();
        this.checkin(connection);
      }
    });

    return clean;
  }

  get connectionDescriptor(): ConnectionDescriptor {
    return this.poolConfig.connectionDescriptor;
  }

  isActiveConnection(): DatabaseAdapter | null {
    const connection = this.connectionLease().connection;
    return connection instanceof Promise ? null : connection;
  }

  get activeConnection(): DatabaseAdapter | null {
    return this.isActiveConnection();
  }

  releaseConnection(_existingLease: Lease | null = null): boolean {
    if (this.isDiscarded()) return false;

    const conn = this.connectionLease().release();
    if (conn) {
      this.checkin(conn);
      return true;
    }
    return false;
  }

  /** @inventedArm if — CONVERGEABLE lease-holds-count-overlapping-blocks */
  async withConnection<T>(
    fn: (conn: DatabaseAdapter) => T | Promise<T>,
    options: { preventPermanentCheckout?: boolean } = {},
  ): Promise<T> {
    const preventPermanentCheckout = options.preventPermanentCheckout ?? false;
    const lease = this.connectionLease();
    const stickyWas = lease.sticky;
    if (preventPermanentCheckout) lease.sticky = false;

    let hold = leaseHolds.get(lease);
    if (!hold) leaseHolds.set(lease, (hold = { holders: 0, release: false }));
    hold.holders++;
    const leave = (release: boolean) => {
      hold.release ||= release;
      if (--hold.holders === 0) {
        if (leaseHolds.get(lease) === hold) leaseHolds.delete(lease);
        if (hold.release && !lease.sticky) this.releaseConnection(lease);
      }
    };

    if (lease.connection) {
      try {
        return await fn(await lease.connection);
      } finally {
        if (preventPermanentCheckout) lease.sticky = stickyWas;
        leave(false);
      }
    } else {
      const checkout = this.checkout();
      try {
        return await fn((lease.connection = await (lease.connection = checkout)));
      } finally {
        if (lease.connection === checkout) lease.connection = null;
        if (preventPermanentCheckout) lease.sticky = stickyWas;
        leave(true);
      }
    }
  }

  /** @inventedArm fork — PERMANENT */
  withPoolTransactionIsolationLevel<T>(
    isolationLevel: string | null,
    transactionOpen: boolean,
    block: () => T,
  ): T {
    if (defaultTransactionIsolationLevel() != null) {
      return IsolatedExecutionState.fork(
        `activerecord_pool_transaction_isolation_level_${this.dbConfig.name}`,
        () => {
          let oldLevel: string | null = null;
          return rbEnsure(
            () => {
              if (
                transactionOpen &&
                this.poolTransactionIsolationLevel !== defaultTransactionIsolationLevel()
              ) {
                throw new TransactionIsolationError(
                  "cannot set default isolation level while transaction is open",
                );
              }

              oldLevel = this.poolTransactionIsolationLevel;
              this.poolTransactionIsolationLevel = isolationLevel;
              return block();
            },
            () => {
              this.poolTransactionIsolationLevel = oldLevel;
            },
          );
        },
      );
    } else {
      return block();
    }
  }

  isConnected(): boolean {
    return this._connections != null && this._connections.some((conn) => conn.isConnected());
  }

  get connections(): DatabaseAdapter[] {
    return rbObjDup(this._connections)!;
  }

  async disconnect(raiseOnAcquisitionTimeout: boolean = true): Promise<void> {
    await this._reaperLock.synchronize(async () => {
      if (this.isDiscarded()) return;

      await this.withExclusivelyAcquiredAllConnections(raiseOnAcquisitionTimeout, () =>
        synchronize.call(this, async () => {
          if (this.isDiscarded()) return;
          for (const conn of this._connections!) {
            if (conn.isInUse()) {
              conn.stealBang();

              ActiveSupport.errorReporter.handle({ source: "active_record.connection_pool" }, () =>
                this.checkin(conn),
              );
            }

            await ActiveSupport.errorReporter.handle(
              { source: "active_record.connection_pool" },
              () => conn.disconnectBang(),
            );
          }
          this._connections = this._pinnedConnection ? [this._pinnedConnection] : [];
          this._leases!.clear();
          this._available!.clear();

          this._activated = false;
        }),
      );
    });
  }

  async disconnectBang(): Promise<void> {
    await this.disconnect(false);
  }

  async discardBang(): Promise<void> {
    await this._reaperLock.synchronize(() =>
      synchronize.call(this, async () => {
        if (this.isDiscarded()) return;
        await Reaper.discardPool(this);
        for (const conn of this._connections ?? []) {
          await conn.discardBang?.();
        }
        this._connections = null;
        this._available = null;
        this._leases = null;
      }),
    );
  }

  isDiscarded(): boolean {
    return this._connections === null;
  }

  isMaintainable(): boolean | Promise<boolean> {
    return (synchronize<boolean>).call(
      this,
      () => (this._connections?.length ?? 0) > 0 || (this.isActivated() && this.minConnections > 0),
    );
  }

  reaperLock<T>(block: () => T | Promise<T>): T | Promise<T> {
    return this._reaperLock.synchronize(block);
  }

  async clearReloadableConnections(raiseOnAcquisitionTimeout: boolean = true): Promise<void> {
    await this.withExclusivelyAcquiredAllConnections(raiseOnAcquisitionTimeout, () =>
      synchronize.call(this, async () => {
        for (const conn of this._connections!) {
          if (conn.isInUse()) {
            conn.stealBang();
            this.checkin(conn);
          }
          if (conn.requiresReloading()) await conn.disconnectBang();
        }
        aryDeleteIf(this._connections!, (conn) => conn.requiresReloading());
        this._available!.clear();
      }),
    );
  }

  async clearReloadableConnectionsBang(): Promise<void> {
    await this.clearReloadableConnections(false);
  }

  async checkout(checkoutTimeout: number = this.checkoutTimeout): Promise<DatabaseAdapter> {
    if (!this._pinnedConnection) {
      return this.checkoutAndVerify(await this.acquireConnection(checkoutTimeout));
    }

    return this._pinnedConnection.lock.synchronize(() =>
      (synchronize<DatabaseAdapter>).call(this, async () => {
        if (this._pinnedConnection) {
          await this._pinnedConnection.verifyBang();
          if (this._connections && !this._connections.includes(this._pinnedConnection)) {
            this._connections.push(this._pinnedConnection);
          }
          return this._pinnedConnection;
        }
        return this.checkoutAndVerify(await this.acquireConnection(checkoutTimeout));
      }),
    );
  }

  checkin(conn: DatabaseAdapter): void {
    if (this._pinnedConnection === conn) return;

    this.connectionLease().clear(conn);

    conn.expire();

    this._available!.add(conn);
  }

  async remove(conn: DatabaseAdapter): Promise<void> {
    let needsNewConnection = false;

    removeConnectionFromThreadCache(this, conn);

    aryDelete(this._connections!, conn);
    this._available!.delete(conn);

    needsNewConnection = this._available!.numWaiting() > this._maintaining;

    if (needsNewConnection) await this.bulkMakeNewConnections(1);
  }

  async reap(): Promise<void> {
    const staleConnections = await (synchronize<DatabaseAdapter[]>).call(this, () => {
      if (this.isDiscarded()) return [];
      const stale = (this._connections ?? []).filter(
        (conn) => conn.isInUse() && !conn.owner!.isAlive(),
      );
      for (const conn of stale) conn.stealBang();
      return stale;
    });

    for (const conn of staleConnections) {
      if (await conn.active()) {
        await conn.resetBang();
        this.checkin(conn);
      } else {
        await this.remove(conn);
      }
    }
  }

  async flush(minimumIdle: number | null = this._idleTimeout): Promise<void> {
    if (minimumIdle == null) return;

    const removedConnections = await (synchronize<DatabaseAdapter[] | undefined>).call(this, () => {
      if (this.isDiscarded()) return;

      const idleConnections = sortBy(
        this._connections!.filter((conn) => !conn.isInUse() && conn.secondsIdle >= minimumIdle),
        (conn) => -conn.secondsIdle,
      );

      const idlesToRetain =
        minimumIdle > 0
          ? this.minConnections - (this._connections!.length - idleConnections.length)
          : 0;

      if (idlesToRetain > 0) {
        idleConnections.splice(Math.max(idleConnections.length - idlesToRetain, 0));
      }

      for (const conn of idleConnections) {
        conn.lease();

        this._available!.delete(conn);
        aryDelete(this._connections!, conn);
      }
      return idleConnections;
    });
    if (removedConnections === undefined) return;

    for (const conn of removedConnections) {
      await conn.disconnectBang();
    }
  }

  async flushBang(): Promise<void> {
    await this.reap();
    await this.flush(-1);

    this._activated = false;
  }

  async prepopulate(): Promise<void> {
    const needNewConnections = await (synchronize<boolean>).call(this, () => {
      if (this.isDiscarded()) return false;

      if (!this._activated) return false;

      return this._connections!.length < this.minConnections;
    });

    if (needNewConnections) {
      let newConn: DatabaseAdapter | null;
      while (
        (newConn = await this.tryToCheckoutNewConnection(
          () => this._connections!.length < this.minConnections,
        ))
      ) {
        newConn.allowPreconnect = true;
        this.checkin(newConn);
      }
    }
  }

  async retireOldConnections(maxAge: number | null = this.maxAge): Promise<void> {
    maxAge ??= Infinity;

    await this.sequentialMaintenance(
      (c) => c.connectionAge != null && c.connectionAge >= c.poolJitter(maxAge),
      async (conn) => {
        await conn.disconnectBang();
      },
    );
  }

  async preconnect(): Promise<void> {
    await this.reaperLock(() =>
      this.sequentialMaintenance(
        (c) => (!c.isConnected() || !c.isVerified()) && c.allowPreconnect,
        async (conn) => {
          try {
            await conn.connectBang();
          } catch (error) {
            if (error instanceof Exception && !(error instanceof StandardError)) throw error;
          }
        },
      ),
    );
  }

  async keepAlive(threshold: number | null = this.keepalive): Promise<void> {
    if (threshold == null) return;

    await this.sequentialMaintenance(
      (c) => (c.secondsSinceLastActivity ?? 0) > c.poolJitter(threshold),
      async (conn) => {
        if (!(await conn.active())) await conn.disconnectBang();
      },
    );
  }

  async recycleBang(): Promise<void> {
    const discarded = await (synchronize<boolean>).call(this, () => {
      if (this.isDiscarded()) return true;

      for (const conn of this._connections!) {
        conn.forceRetirement();
      }
      return false;
    });
    if (discarded) return;

    await this.retireOldConnections();
  }

  numWaitingInQueue(): number {
    return this._available!.numWaiting();
  }

  numAvailableInQueue(): number {
    return this._available!.size();
  }

  stat(): {
    size: number | null;
    connections: number;
    busy: number;
    dead: number;
    idle: number;
    waiting: number;
    checkoutTimeout: number;
  } {
    return {
      size: this.size,
      connections: this._connections!.length,
      busy: count(this._connections!, (c: DatabaseAdapter) => c.isInUse() && c.owner!.isAlive()),
      dead: count(this._connections!, (c: DatabaseAdapter) => c.isInUse() && !c.owner!.isAlive()),
      idle: count(this._connections!, (c: DatabaseAdapter) => !c.isInUse()),
      waiting: this.numWaitingInQueue(),
      checkoutTimeout: this.checkoutTimeout,
    };
  }

  scheduleQuery(futureResult: { executeOrSkip(): Promise<void> | void }): void {
    this.asyncExecutor!.post(() => futureResult.executeOrSkip());
  }

  newConnection(): DatabaseAdapter | Promise<DatabaseAdapter> {
    try {
      const connection = this.dbConfig.newConnection() as DatabaseAdapter;
      connection.pool = this;
      return connection;
    } catch (ex) {
      if (ex instanceof ConnectionNotEstablished) throw ex.setPool(this);
      throw ex;
    }
  }

  get poolTransactionIsolationLevel(): string | null {
    const isolationLevelKey = `activerecord_pool_transaction_isolation_level_${this.dbConfig.name}`;
    return IsolatedExecutionState.get<string | null>(isolationLevelKey) ?? null;
  }

  set poolTransactionIsolationLevel(isolationLevel: string | null) {
    const isolationLevelKey = `activerecord_pool_transaction_isolation_level_${this.dbConfig.name}`;
    IsolatedExecutionState.set(isolationLevelKey, isolationLevel);
  }

  private connectionLease(): Lease {
    return this._leases!.get(IsolatedExecutionState.context());
  }

  private buildAsyncExecutor(): ThreadPoolExecutor | null {
    switch (asyncQueryExecutor()) {
      case "multi_thread_pool":
        if (this.dbConfig.maxThreads > 0) {
          const nameWithShard = [this.nameInspect(), this.shardInspect()]
            .join("-")
            .replaceAll("_", "-");
          return new ThreadPoolExecutor({
            name: `ActiveRecord-${nameWithShard}-async-query-executor`,
            minThreads: this.dbConfig.minThreads,
            maxThreads: this.dbConfig.maxThreads,
            maxQueue: this.dbConfig.maxQueue,
            fallbackPolicy: "caller_runs",
          });
        }
        return null;
      case "global_thread_pool":
        return globalThreadPoolAsyncQueryExecutor();
      default:
        return null;
    }
  }

  private async checkoutAndVerify(c: DatabaseAdapter): Promise<DatabaseAdapter> {
    try {
      await c.cleanBang();
      return c;
    } catch (err) {
      await this.remove(c);
      await c.disconnectBang();
      throw err;
    }
  }

  private nameInspect(): string | null {
    return this.dbConfig.name == "primary" ? null : rbInspect(this.dbConfig.name);
  }

  private shardInspect(): string | null {
    return this.shard == "default"
      ? null
      : typeof this.shard === "number"
        ? rbInspect(this.shard)
        : `:${this.shard}`;
  }

  inspect(): string {
    const nameField = this.nameInspect() != null ? ` name=${this.nameInspect()}` : "";
    const shardField = this.shardInspect() != null ? ` shard=${this.shardInspect()}` : "";

    return `#<${rbModName(this.constructor)} env_name=${rbInspect(this.dbConfig.envName)}${nameField} role=:${this.role}${shardField}>`;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE with-connection-sync-is-a-lease-no-claude-md-section-ratifies
   */
  withConnectionSync<T>(
    fn: (conn: DatabaseAdapter) => T,
    options: { preventPermanentCheckout?: boolean } = {},
  ): T {
    const preventPermanentCheckout = options.preventPermanentCheckout ?? false;
    const lease = this.connectionLease();
    const stickyWas = lease.sticky;
    if (preventPermanentCheckout) lease.sticky = false;

    const ensure = (release: boolean, result?: T): T => {
      if (result instanceof Promise) {
        let hold = leaseHolds.get(lease);
        if (!hold) leaseHolds.set(lease, (hold = { holders: 0, release: false }));
        hold.holders++;
        hold.release ||= release;
        return result.finally(() => {
          if (preventPermanentCheckout) lease.sticky = stickyWas;
          if (--hold.holders === 0) {
            if (leaseHolds.get(lease) === hold) leaseHolds.delete(lease);
            if (hold.release && !lease.sticky) this.releaseConnection(lease);
          }
        }) as T;
      }
      const restore = () => {
        if (preventPermanentCheckout) lease.sticky = stickyWas;
        if (release && !lease.sticky) this.releaseConnection(lease);
      };
      restore();
      return result as T;
    };

    let result: T;
    const release = !lease.connection;
    try {
      if (lease.connection && !(lease.connection instanceof Promise)) {
        result = fn(lease.connection);
      } else {
        const pinned = this._pinnedConnection;
        if (pinned && this._connections && !this._connections.includes(pinned)) {
          this._connections.push(pinned);
        }
        const conns = this._connections;
        const borrowed =
          !pinned &&
          !this.isDiscarded() &&
          conns &&
          !this._available?.isAny() &&
          this.maxConnections != null &&
          conns.length + this._nowConnecting >= this.maxConnections
            ? conns.find((c) => c.isInUse() && !c.isTransactionOpen())
            : undefined;
        if (borrowed) {
          const value = fn(borrowed);
          if (value instanceof Promise) {
            const error = new RuntimeError(
              "withConnectionSync borrowed a busy connection; its block must not go async",
            );
            value.catch((reason: Error) => {
              ActiveSupport.errorReporter.report(reason, { handled: true });
            });
            throw error;
          }
          return ensure(false, value);
        }
        const conn = pinned ?? this.acquireConnectionSync(this.checkoutTimeout);
        /** @inventedArm if — CONVERGEABLE with-connection-sync-is-a-lease-no-claude-md-section-ratifies */
        if (lease.connection instanceof Promise) {
          const restore = () => {
            if (preventPermanentCheckout) lease.sticky = stickyWas;
            this.checkin(conn);
          };
          let value: T;
          try {
            value = fn(conn);
          } catch (error) {
            restore();
            throw error;
          }
          if (value instanceof Promise) return value.finally(restore) as T;
          restore();
          return value;
        }
        result = fn((lease.connection = conn));
      }
    } catch (error) {
      ensure(release);
      throw error;
    }
    return ensure(release, result);
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE sync-reads-of-async-reflection-retire-with-rfc-0073
   */
  acquireConnectionSync(checkoutTimeout: number): DatabaseAdapter {
    const pinned = this._pinnedConnection;
    if (pinned) return pinned;
    if (this.isDiscarded()) {
      throw new ConnectionNotEstablished("Connection pool has been discarded");
    }
    const tryToCheckoutNewConnection = (): DatabaseAdapter | null => {
      if (
        this._threadsBlockingNewConnections !== 0 ||
        (this.maxConnections != null &&
          this._connections!.length + this._nowConnecting >= this.maxConnections)
      ) {
        return null;
      }
      if (
        this._connections!.length > 0 ||
        this._originalContext !== IsolatedExecutionState.context()
      ) {
        this._activated = true;
      }
      this._nowConnecting += 1;
      try {
        const conn = this.checkoutNewConnection();
        if (conn instanceof Promise) throw new ConnectionNotEstablished("async newConnection");
        conn.pool = this;
        this._connections!.push(conn);
        conn.lease();
        return conn;
      } finally {
        this._nowConnecting -= 1;
      }
    };
    let conn = this._available?.poll() ?? tryToCheckoutNewConnection();
    if (!conn) {
      this.reap().catch((err) => {
        console.warn(`[trails] reap failed: ${err instanceof Error ? err.message : String(err)}`);
      });
      conn = this._available?.poll() ?? tryToCheckoutNewConnection();
    }
    if (!conn) {
      throw new ConnectionTimeoutError(
        `Could not obtain a connection from the pool within ${checkoutTimeout} seconds`,
        { connectionPool: this },
      );
    }
    try {
      const ran = conn.cleanBang();
      if (ran instanceof Promise) {
        const error = new RuntimeError(
          "Async :checkout callback on a synchronous connection lease",
        );
        ran.catch((reason: Error) => {
          ActiveSupport.errorReporter.report(reason, { handled: true });
        });
        throw error;
      }
      conn._queryCache ||= this.queryCache;
      return conn;
    } catch (err) {
      const c = conn;
      this._trackCloseDrain(this.remove(c).then(() => c.disconnectBang()));
      throw err;
    }
  }

  /** @internal */
  private _trackCloseDrain(drain: Promise<void> | undefined): void {
    if (!drain) return;
    this._pendingCloseDrains.add(drain);
    const forget = (): void => {
      this._pendingCloseDrains.delete(drain);
    };
    drain.then(forget, forget);
  }

  private sequentialMaintenance = sequentialMaintenance;
  private checkoutForMaintenance = checkoutForMaintenance;
  private returnFromMaintenance = returnFromMaintenance;
  private removeFromMaintenance = removeFromMaintenance;
  private tryToQueueForBackgroundConnection = tryToQueueForBackgroundConnection;
  private bulkMakeNewConnections = bulkMakeNewConnections;
  private withExclusivelyAcquiredAllConnections = withExclusivelyAcquiredAllConnections;
  private attemptToCheckoutAllExistingConnections = attemptToCheckoutAllExistingConnections;
  private withNewConnectionsBlocked = withNewConnectionsBlocked;
  private acquireConnection = acquireConnection;
  private tryToCheckoutNewConnection = tryToCheckoutNewConnection;
  private adoptConnection = adoptConnection;
  private checkoutNewConnection = checkoutNewConnection;
}

rbDefineInspectCustom(ConnectionPool);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `prepend QueryCache::ConnectionPoolConfiguration` (`connection_pool.rb:238`); the class/interface merge is how a mixin surfaces on the type side, and the interface adds no member of its own.
export interface ConnectionPool extends ConnectionPoolConfiguration {}
prepend(ConnectionPool, ConnectionPoolConfiguration);
ConnectionAdapters.ConnectionPool = ConnectionPool;

// @internal
type Pool = any;

/** @internal */
async function sequentialMaintenance(
  this: Pool,
  candidateSelector: (conn: DatabaseAdapter) => boolean,
  maintenanceWork: (conn: DatabaseAdapter) => Promise<void>,
): Promise<void> {
  const connectionsVisited = new Set<DatabaseAdapter>();

  const performWork = async (): Promise<boolean> => {
    const connectionToMaintain = await (synchronize<DatabaseAdapter | undefined>).call(this, () => {
      if (!this.isDiscarded()) {
        const connectionToMaintain = sortBy(
          (this._connections as DatabaseAdapter[])
            .filter((conn) => !conn.isInUse())
            .filter(candidateSelector),
          (conn) => conn.secondsIdle,
        ).find((conn) => !connectionsVisited.has(conn));
        if (connectionToMaintain) this.checkoutForMaintenance(connectionToMaintain);
        return connectionToMaintain;
      }
    });

    if (connectionToMaintain) {
      connectionsVisited.add(connectionToMaintain);

      this.asyncExecutor?.post(performWork);

      try {
        await maintenanceWork(connectionToMaintain);
      } finally {
        this.returnFromMaintenance(connectionToMaintain);
      }

      return true;
    }
    return false;
  };

  if (this.asyncExecutor) {
    this.asyncExecutor.post(performWork);
  } else {
    while (await performWork());
  }
}

/** @internal */
function checkoutForMaintenance(this: Pool, conn: DatabaseAdapter): DatabaseAdapter {
  this._maintaining += 1;
  this._available.delete(conn);
  conn.lease();
  return conn;
}

/** @internal */
function returnFromMaintenance(this: Pool, conn: DatabaseAdapter): void {
  conn.expire(false);
  this._available.addBack(conn);
  this._maintaining -= 1;
}

/** @internal */
async function removeFromMaintenance(this: Pool, conn: DatabaseAdapter): Promise<void> {
  await (synchronize<void>).call(this, async () => {
    this._maintaining -= 1;
    await this.remove(conn);
  });
}

/** @internal */
async function bulkMakeNewConnections(this: Pool, numNewConnsNeeded: number): Promise<void> {
  for (let i = 0; i < numNewConnsNeeded; i++) {
    const conn = await this.tryToCheckoutNewConnection();
    if (conn) this.checkin(conn);
  }
}

/** @internal */
async function withExclusivelyAcquiredAllConnections<R>(
  this: Pool,
  raiseOnAcquisitionTimeout: boolean,
  block: () => R | Promise<R>,
): Promise<R> {
  return this._reaperLock.synchronize(() =>
    this.withNewConnectionsBlocked(async () => {
      await this.attemptToCheckoutAllExistingConnections(raiseOnAcquisitionTimeout);
      return block();
    }),
  );
}

/** @internal */
async function attemptToCheckoutAllExistingConnections(
  this: Pool,
  raiseOnAcquisitionTimeout: boolean = true,
): Promise<void> {
  let releaseNewlyCheckedOut = false;
  const newlyCheckedOut: DatabaseAdapter[] = [];
  try {
    const collectedConns = await (synchronize<DatabaseAdapter[]>).call(this, async () => {
      await this.reap();

      return (this._connections as DatabaseAdapter[]).filter(
        (conn) => conn.owner === IsolatedExecutionState.context(),
      );
    });

    const timeoutTime = performance.now() / 1000 + this.checkoutTimeout * 2;

    await this._available.withABiasFor(IsolatedExecutionState.context(), async () => {
      for (;;) {
        const done = await (synchronize<boolean>).call(this, async () => {
          if (collectedConns.length === this._connections.length && this._nowConnecting === 0) {
            return true;
          }

          let remainingTimeout = timeoutTime - performance.now() / 1000;
          if (remainingTimeout < 0) remainingTimeout = 0;
          const conn = await checkoutForExclusiveAccess(this, remainingTimeout);
          collectedConns.push(conn);
          newlyCheckedOut.push(conn);
          return false;
        });
        if (done) return;
      }
    });
  } catch (err) {
    if (err instanceof ExclusiveConnectionTimeoutError) {
      if (raiseOnAcquisitionTimeout) {
        releaseNewlyCheckedOut = true;
        throw err;
      }
      return;
    }
    releaseNewlyCheckedOut = true;
    throw err;
  } finally {
    if (releaseNewlyCheckedOut) {
      for (const conn of newlyCheckedOut) this.checkin(conn);
    }
  }
}

/** @internal */
async function checkoutForExclusiveAccess(
  pool: Pool,
  checkoutTimeout: number,
): Promise<DatabaseAdapter> {
  try {
    return await pool.checkout(checkoutTimeout);
  } catch (err) {
    if (err instanceof ConnectionTimeoutError) {
      let msg = `could not obtain ownership of all database connections in ${checkoutTimeout} seconds`;

      const threadReport: string[] = [];
      for (const conn of pool._connections as DatabaseAdapter[]) {
        const owner = conn.owner;
        if (owner !== IsolatedExecutionState.context()) {
          threadReport.push(`${String(conn)} is owned by ${String(owner)}`);
        }
      }

      if (threadReport.length > 0) msg += ` (${threadReport.join(", ")})`;

      throw new ExclusiveConnectionTimeoutError(msg, { connectionPool: pool });
    }
    throw err;
  }
}

/** @internal */
async function withNewConnectionsBlocked<R>(this: Pool, block: () => Promise<R>): Promise<R> {
  this._threadsBlockingNewConnections += 1;
  try {
    return await block();
  } finally {
    this._threadsBlockingNewConnections -= 1;
    if (this._threadsBlockingNewConnections === 0) {
      const waiters = this.numWaitingInQueue();
      let need = waiters;
      this._available?.clear?.();
      for (const conn of this._connections ?? []) {
        if (conn.isInUse()) continue;

        this._available?.add(conn);
        need -= 1;
      }
      if (need > 0) await this.bulkMakeNewConnections(need);
    }
  }
}

/** @internal */
async function acquireConnection(this: Pool, checkoutTimeout: number): Promise<DatabaseAdapter> {
  const tagPool = (err: unknown) => {
    if (err instanceof ConnectionTimeoutError) err.setPool(this);
    return err;
  };
  const ensureLive = () => {
    if (this.isDiscarded?.()) {
      throw new ConnectionNotEstablished("Connection pool has been discarded", {
        connectionPool: this,
      });
    }
  };
  try {
    ensureLive();
    let conn: DatabaseAdapter | null | undefined =
      this._available?.poll() ??
      (await (this.tryToQueueForBackgroundConnection(checkoutTimeout) ??
        this.tryToCheckoutNewConnection()));
    if (conn) return conn;
    await this.reap();
    ensureLive();
    conn =
      this._available?.poll() ??
      (await (this.tryToQueueForBackgroundConnection(checkoutTimeout) ??
        this.tryToCheckoutNewConnection()));
    if (conn) return conn;
    const polled = this._available?.poll(checkoutTimeout);
    const waited = polled instanceof Promise;
    const result = await polled;
    if (result == null) {
      throw new ConnectionTimeoutError(
        `Could not obtain a connection from the pool within ${checkoutTimeout} seconds`,
        { connectionPool: this },
      );
    }
    if (waited) ensureLive();
    return result;
  } catch (err) {
    throw tagPool(err);
  }
}

/** @internal */
function tryToQueueForBackgroundConnection(
  this: Pool,
  checkoutTimeout: number,
): Promise<DatabaseAdapter> | DatabaseAdapter | null {
  if (!(this._maintaining > 0)) return null;

  if (!(this._maintaining > this._available.numWaiting())) return null;

  return this._available.poll(checkoutTimeout);
}

/** @internal */
export function removeConnectionFromThreadCache(
  pool: Pool,
  conn: DatabaseAdapter,
  ownerThread: Thread | Fiber | null = conn.owner,
): void {
  if (ownerThread) {
    pool._leases.get(ownerThread).clear(conn);
  }
}

/** @internal */
function release(pool: Pool, conn: DatabaseAdapter, ownerThread?: Thread | Fiber | null): void {
  removeConnectionFromThreadCache(pool, conn, ownerThread);
}

/** @internal */
async function tryToCheckoutNewConnection(
  this: Pool,
  block?: () => boolean,
): Promise<DatabaseAdapter | null> {
  if (this.isDiscarded()) return null;

  let doCheckout = false;
  if (
    this._threadsBlockingNewConnections === 0 &&
    (this.maxConnections == null ||
      this._connections!.length + this._nowConnecting < this.maxConnections) &&
    (!block || block())
  ) {
    if (
      this._connections!.length > 0 ||
      this._originalContext !== IsolatedExecutionState.context()
    ) {
      this._activated = true;
    }

    this._nowConnecting += 1;
    doCheckout = true;
  }
  if (!doCheckout) return null;
  let conn: DatabaseAdapter | undefined;
  try {
    conn = await this.checkoutNewConnection();
  } finally {
    await synchronize.call(this, async () => {
      this._nowConnecting -= 1;
      if (conn) {
        if (this.isDiscarded()) {
          await conn.discardBang();
        } else {
          const adopted = this.adoptConnection(conn);
          conn.lease();
          await adopted;
        }
      }
    });
  }
  return conn!;
}

/** @internal */
async function adoptConnection(this: Pool, conn: DatabaseAdapter): Promise<void> {
  conn.pool = this;
  this._connections.push(conn);

  if (this._boundSchemaCache == null && lazilyLoadSchemaCache()) {
    const lease = this.connectionLease();
    const pending = lease.connection;
    const hold = leaseHolds.get(lease);
    lease.connection = null;
    leaseHolds.delete(lease);
    try {
      await this.schemaCache.loadBang();
    } finally {
      lease.connection ||= pending;
      if (hold) leaseHolds.set(lease, hold);
    }
  }
}

/** @internal */
function checkoutNewConnection(this: Pool): DatabaseAdapter | Promise<DatabaseAdapter> {
  if (!this.automaticReconnect) {
    throw new ConnectionNotEstablished();
  }
  return this.newConnection();
}

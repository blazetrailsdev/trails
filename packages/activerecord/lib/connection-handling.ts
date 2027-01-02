import { Relation } from "./relation.js";
import type { AbstractModel, Base } from "./base.js";
import { ActiveRecord } from "./namespaces.js";
import type { AbstractAdapter as DatabaseAdapter } from "./connection-adapters/abstract-adapter.js";
import type { ConnectionPool } from "./connection-adapters/abstract/connection-pool.js";
import type { HashConfig } from "./database-configurations/hash-config.js";
import { DatabaseConfig } from "./database-configurations/database-config.js";
import { NotImplementedError, ActiveRecordError } from "./errors.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  connectedToStack,
  currentRole as coreCurrentRole,
  currentShard as coreCurrentShard,
  isApplicationRecordClass as coreIsApplicationRecordClass,
  configurations as baseConfigurations,
} from "./core.js";
import {
  IsolatedExecutionState,
  TopLevel,
  any,
  getEnv,
  isPresent,
  presence,
} from "@blazetrails/activesupport";
import * as ConnectionHandlingModule from "./connection-handling.js";
import { readingRole } from "./active-record.js";
import { permanentConnectionCheckout } from "./active-record.js";
import { deprecator } from "./deprecator.js";

const PROHIBIT_SHARD_SWAPPING_KEY = Symbol.for("ar_prohibit_shard_swapping");

export async function connectsTo(
  this: AbstractModel,
  options: {
    database?: Record<string, string | Record<string, unknown>>;
    shards?:
      | Record<string, Record<string, string | Record<string, unknown>>>
      | Map<string | number, Record<string, string | Record<string, unknown>>>;
  },
): Promise<ConnectionPool[]> {
  if (!(this === ActiveRecord.Base || this.isAbstractClass())) {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_handling.rb:82 cluster=connection-pool
    throw new NotImplementedError(
      "`connects_to` can only be called on ActiveRecord::Base or abstract classes",
    );
  }

  const database = options.database ?? {};
  const shards: Map<string | number, Record<string, unknown>> = options.shards instanceof Map
    ? options.shards
    : new Map(Object.entries(options.shards ?? {}));

  if (Object.keys(database).length > 0 && shards.size > 0) {
    throw new ArgumentError(
      "`connects_to` can only accept a `database` or `shards` argument, but not both arguments.",
    );
  }

  const connections: ConnectionPool[] = [];

  this._shardKeys = [...shards.keys()];

  if (shards.size === 0) {
    shards.set("default", database);
  }

  this.defaultShard = [...shards.keys()][0];

  for (const [shard, databaseKeys] of shards) {
    for (const [role, databaseKey] of Object.entries(databaseKeys)) {
      const dbConfig = resolveConfigForConnection.call(this, databaseKey)!;

      this.connectionClass = true;
      connections.push(
        await this.connectionHandler.establishConnection(dbConfig, {
          ownerName: this,
          role,
          shard,
        }),
      );
    }
  }

  return connections;
}

export function connectedTo<T>(
  this: AbstractModel,
  options: { role?: string; shard?: string | number; preventWrites?: boolean },
  fn: () => T,
): T {
  if (!(this === ActiveRecord.Base || this.isAbstractClass())) {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_handling.rb:138 cluster=connection-pool
    throw new NotImplementedError(
      "calling `connected_to` is only allowed on ActiveRecord::Base or abstract classes.",
    );
  }

  if (!this.isConnectionClass() && !isPrimaryClass.call(this)) {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_handling.rb:142 cluster=connection-pool
    throw new NotImplementedError(
      "calling `connected_to` is only allowed on the abstract class that established the connection.",
    );
  }

  const { role, shard, preventWrites = false } = options;
  if (role == null && shard == null) {
    throw new ArgumentError("must provide a `shard` and/or `role`.");
  }

  return withRoleAndShard.call(this, role, shard, preventWrites, fn) as T;
}

type ConnectedToManyOptions = { role: string; shard?: string | number; preventWrites?: boolean };

export function connectedToMany<T>(
  this: AbstractModel,
  classes: (typeof Base)[],
  options: ConnectedToManyOptions,
  fn: () => T,
): T;
export function connectedToMany<T>(
  this: AbstractModel,
  ...args: [typeof Base, ...(typeof Base)[], ConnectedToManyOptions, () => T]
): T;
export function connectedToMany<T>(this: AbstractModel, ...classes: unknown[]): T {
  const block = classes.pop() as () => T;
  const options = classes.pop() as ConnectedToManyOptions;
  if (!("role" in options)) throw new ArgumentError("missing keyword: :role");
  const { role, shard } = options;
  let { preventWrites = false } = options;
  classes = classes.flat();

  if (this !== ActiveRecord.Base || classes.includes(ActiveRecord.Base)) {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_handling.rb:169 cluster=connection-pool
    throw new NotImplementedError("connected_to_many can only be called on ActiveRecord::Base.");
  }

  if (role === readingRole()) preventWrites = true;

  let entry: Parameters<typeof appendToConnectedToStack>[0];
  appendToConnectedToStack((entry = { role, shard, preventWrites, klasses: classes }));
  return rbEnsure(
    () => block(),
    () => {
      const stack = connectedToStack();
      stack.splice(stack.lastIndexOf(entry), 1);
    },
  );
}

export async function connectedToAllShards<T>(
  this: AbstractModel,
  { role, preventWrites }: { role?: string; preventWrites?: boolean },
  blk: () => T,
): Promise<Awaited<T>[]> {
  const results: Awaited<T>[] = [];
  for (const shard of shardKeys.call(this)) {
    results.push(await (connectedTo.call(this, { shard, role, preventWrites }, blk) as T));
  }
  return results;
}

export function connectingTo(
  this: AbstractModel,
  options: { role?: string; shard?: string | number; preventWrites?: boolean },
): void {
  const { role = this.defaultRole, shard = this.defaultShard } = options;
  let { preventWrites = false } = options;
  if (role === readingRole()) preventWrites = true;

  appendToConnectedToStack({ role, shard, preventWrites, klasses: [this] });
}

export function isConnectedTo(
  this: AbstractModel,
  options: { role: string; shard?: string | number },
): boolean {
  return (
    coreCurrentRole.call(this) === options.role &&
    coreCurrentShard.call(this) === (options.shard ?? ActiveRecord.Base.defaultShard)
  );
}

export function whilePreventingWrites<T>(this: AbstractModel, fn: () => T, enabled = true): T {
  return connectedTo.call(
    this,
    { role: coreCurrentRole.call(this), preventWrites: enabled },
    fn,
  ) as T;
}

export function prohibitShardSwapping<T>(fn: () => T, enabled: boolean | null = true): T {
  const prevValue = IsolatedExecutionState.get<boolean | null>(PROHIBIT_SHARD_SWAPPING_KEY);
  return rbEnsure(
    () => {
      IsolatedExecutionState.set(PROHIBIT_SHARD_SWAPPING_KEY, enabled);
      return fn();
    },
    () => {
      IsolatedExecutionState.set(PROHIBIT_SHARD_SWAPPING_KEY, prevValue);
    },
  );
}

export function isShardSwappingProhibited(): boolean | null {
  return IsolatedExecutionState.get<boolean | null>(PROHIBIT_SHARD_SWAPPING_KEY) ?? null;
}

export function clearQueryCachesForCurrentThread(this: AbstractModel): void {
  this.connectionHandler.eachConnectionPool((pool) => {
    (pool as unknown as { clearQueryCache?: () => void }).clearQueryCache?.();
  });
}

export function leaseConnection(this: AbstractModel): Promise<DatabaseAdapter> {
  return this.connectionPool().leaseConnection();
}

export function releaseConnection(this: AbstractModel): boolean {
  return this.connectionPool().releaseConnection();
}

export async function withConnection<T>(
  this: AbstractModel,
  fn: (conn: DatabaseAdapter) => T | Promise<T>,
  options?: { preventPermanentCheckout?: boolean; checkoutTimeout?: number },
): Promise<T> {
  return this.connectionPool().withConnection(fn, options);
}

export function connectionDbConfig(this: AbstractModel) {
  return this.connectionPool().dbConfig;
}

export function connectionPool(this: AbstractModel): ConnectionPool {
  return this.connectionHandler.retrieveConnectionPool(connectionSpecificationName.call(this), {
    role: this.currentRole(),
    shard: this.currentShard(),
    strict: true,
  })!;
}

export function retrieveConnection(this: AbstractModel): Promise<DatabaseAdapter> {
  return this.connectionHandler.retrieveConnection(connectionSpecificationName.call(this), {
    role: this.currentRole(),
    shard: this.currentShard(),
  });
}

export function isConnected(this: AbstractModel): boolean {
  return this.connectionHandler.isConnected(connectionSpecificationName.call(this), {
    role: this.currentRole(),
    shard: this.currentShard(),
  });
}

/** @deprecated */
export async function connection(this: AbstractModel): Promise<DatabaseAdapter | null> {
  const pool = this.connectionPool();
  if (pool.isPermanentLease()) {
    const setting = permanentConnectionCheckout();
    if (setting === "deprecated") {
      deprecator().warn(`Called deprecated \`ActiveRecord::Base.connection\` method.

Either use \`with_connection\` or \`lease_connection\`.
`);
    } else if (setting === "disallowed") {
      throw new ActiveRecordError(`Called deprecated \`ActiveRecord::Base.connection\` method.

Either use \`with_connection\` or \`lease_connection\`.
`);
    }
    return pool.leaseConnection();
  } else {
    return pool.activeConnection;
  }
}

export function isPrimaryClass(this: AbstractModel): boolean | undefined {
  return this === ActiveRecord.Base || coreIsApplicationRecordClass.call(this);
}

export function adapterClass(this: AbstractModel): typeof DatabaseAdapter {
  return this.connectionPool().dbConfig.adapterClass();
}

export async function removeConnection(this: AbstractModel): Promise<HashConfig | undefined> {
  let name: string | null | undefined;
  if (Object.hasOwn(this, "_connectionSpecificationName")) {
    name = this._connectionSpecificationName;
  }

  if (
    this.connectionHandler.retrieveConnectionPool(name, {
      role: this.currentRole(),
      shard: this.currentShard(),
    })
  ) {
    (this as typeof Base).connectionSpecificationName = null;
  }
  return this.connectionHandler.removeConnectionPool(name, {
    role: this.currentRole(),
    shard: this.currentShard(),
  });
}

export function connectionSpecificationName(this: AbstractModel): string {
  const connectionSpecificationName = Object.hasOwn(this, "_connectionSpecificationName")
    ? this._connectionSpecificationName
    : null;
  if (connectionSpecificationName == null) {
    return this === ActiveRecord.Base
      ? "ActiveRecord::Base"
      : (Object.getPrototypeOf(this) as typeof Base).connectionSpecificationName;
  }
  return connectionSpecificationName;
}

export function schemaCache(this: AbstractModel) {
  return this.connectionPool().schemaCache;
}

export function clearCacheBang(this: AbstractModel): void {
  this.connectionPool().schemaCache.clearBang();
}

export function shardKeys(this: AbstractModel): (string | number)[] {
  const connClass = this.connectionClassForSelf();
  return connClass._shardKeys ?? [];
}

export function isSharded(this: AbstractModel): boolean {
  return any(shardKeys.call(this));
}

/**
 * @internal
 * @inventedArm if — PERMANENT
 */
export function withRoleAndShard<T>(
  this: AbstractModel,
  role: string | undefined,
  shard: string | number | undefined,
  preventWrites: boolean,
  fn: () => T,
): T {
  if (role === readingRole()) preventWrites = true;

  let entry: Parameters<typeof appendToConnectedToStack>[0];
  appendToConnectedToStack((entry = { role, shard, preventWrites, klasses: [this] }));
  return rbEnsure(
    () => {
      const load = (returnValue: unknown) => {
        if (returnValue instanceof Relation) return returnValue.load();
        return returnValue;
      };
      const returnValue = fn();
      return (returnValue instanceof Promise ? returnValue.then(load) : load(returnValue)) as T;
    },
    () => {
      const stack = connectedToStack();
      stack.splice(stack.lastIndexOf(entry), 1);
    },
  );
}

/** @internal */
export function appendToConnectedToStack(entry: {
  role?: string;
  shard?: string | number;
  preventWrites?: boolean;
  klasses: any[];
}): void {
  if (isShardSwappingProhibited() && isPresent(entry.shard)) {
    throw new ArgumentError("cannot swap `shard` while shard swapping is prohibited.");
  }
  connectedToStack().push(entry);
}

export const TRAILS_ENV = (): string | null | undefined =>
  TopLevel.Trails?.env?.toString() ??
  presence(getEnv("TRAILS_ENV")) ??
  presence(getEnv("RACK_ENV"));

export const DEFAULT_ENV = (): string => TRAILS_ENV() || "default_env";

export async function establishConnection(
  this: AbstractModel,
  configOrEnv?:
    | string
    | DatabaseConfig
    | {
        adapter?: string;
        url?: string;
        database?: string;
        host?: string;
        port?: number | string;
        username?: string;
        password?: string;
        [key: string]: unknown;
      },
): Promise<ConnectionPool> {
  configOrEnv ??= `:${DEFAULT_ENV()}`;
  const dbConfig = this.resolveConfigForConnection(configOrEnv)!;
  return this.connectionHandler.establishConnection(dbConfig, {
    ownerName: this,
    role: this.currentRole(),
    shard: this.currentShard(),
  });
}

export const ConnectionHandling = {
  connectsTo,
  connectedTo,
  connectedToMany,
  connectedToAllShards,
  connectingTo,
  isConnectedTo,
  whilePreventingWrites,
  prohibitShardSwapping,
  isShardSwappingProhibited,
  clearQueryCachesForCurrentThread,
  leaseConnection,
  releaseConnection,
  withConnection,
  connectionDbConfig,
  connectionPool,
  retrieveConnection,
  isConnected,
  connection,
  isPrimaryClass,
  adapterClass,
  removeConnection,
  schemaCache,
  clearCacheBang,
  shardKeys,
  isSharded,
  withRoleAndShard,
  appendToConnectedToStack,
};

/** @internal */
export function resolveConfigForConnection(
  this: AbstractModel,
  configOrEnv: unknown,
): HashConfig | null {
  const name = rbModName(this);
  if (name == null) throw new RuntimeError("Anonymous class is not allowed.");
  this._connectionSpecificationName = isPrimaryClass.call(this) ? "ActiveRecord::Base" : name;
  return baseConfigurations().resolve(configOrEnv);
}

ActiveRecord.ConnectionHandling = ConnectionHandlingModule;

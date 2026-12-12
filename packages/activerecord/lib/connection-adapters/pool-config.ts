import type { HashConfig } from "../database-configurations/hash-config.js";
import type { AbstractAdapter as DatabaseAdapter } from "./abstract-adapter.js";
import { ConnectionPool } from "./abstract/connection-pool.js";
import { ConnectionDescriptor, type ConnectionOwner } from "./abstract/connection-handler.js";
import { SchemaReflection } from "./schema-cache.js";
import { synchronize } from "@blazetrails/activesupport";
import { ForkTracker } from "@blazetrails/activesupport/fork-tracker";
import { ObjectSpace } from "@blazetrails/ruby-compat/object-space";

const INSTANCES = new ObjectSpace.WeakMap<PoolConfig, PoolConfig>();

export class PoolConfig {
  readonly role: string;
  readonly shard: string;
  readonly dbConfig: HashConfig;
  private _pool: ConnectionPool | null = null;
  private _connectionDescriptor!: ConnectionDescriptor;
  private _schemaReflection: SchemaReflection | null = null;
  private _serverVersion: unknown = null;

  get connectionDescriptor(): ConnectionDescriptor {
    return this._connectionDescriptor;
  }

  set connectionDescriptor(value: ConnectionDescriptor | ConnectionOwner) {
    if (value instanceof ConnectionDescriptor) {
      this._connectionDescriptor = value;
    } else {
      this._connectionDescriptor = new ConnectionDescriptor(value.name, value.isPrimaryClass());
    }
  }

  get schemaReflection(): SchemaReflection {
    return (this._schemaReflection ??= new SchemaReflection(this.dbConfig.lazySchemaCachePath()));
  }

  set schemaReflection(value: SchemaReflection) {
    this._schemaReflection = value;
  }

  serverVersion(connection: DatabaseAdapter): unknown {
    return (
      this._serverVersion ??
      connection.lock.synchronize(
        async () => (this._serverVersion ??= await connection.getDatabaseVersion()),
      )
    );
  }

  setServerVersion(value: unknown): void {
    this._serverVersion = value;
  }

  static async discardPoolsBang(): Promise<void> {
    await INSTANCES.eachKey((c) => c.discardPoolBang());
  }

  static async disconnectAllBang(): Promise<void> {
    await INSTANCES.eachKey((c) => c.disconnectBang({ automaticReconnect: true }));
  }

  constructor(
    connectionClass: ConnectionDescriptor | ConnectionOwner,
    dbConfig: HashConfig,
    role: string = "writing",
    shard: string = "default",
  ) {
    this.connectionDescriptor = connectionClass;
    this.dbConfig = dbConfig;
    this.role = role;
    this.shard = shard;

    INSTANCES.set(this, this);
  }

  async disconnectBang({
    automaticReconnect = false,
  }: { automaticReconnect?: boolean } = {}): Promise<void> {
    if (!this._pool) return;

    await synchronize.call(this, async () => {
      if (!this._pool) return;

      this._pool.automaticReconnect = automaticReconnect;
      await this._pool.disconnectBang();
    });
  }

  get pool(): ConnectionPool {
    return (this._pool ??= new ConnectionPool(this));
  }

  async discardPoolBang(): Promise<void> {
    if (!this._pool) return;

    await synchronize.call(this, async () => {
      if (!this._pool) return;

      await this._pool.discardBang();
      this._pool = null;
    });
  }
}

ForkTracker.afterFork(() => PoolConfig.discardPoolsBang());

export interface TrailsAdapterOptions {
  statementLimit?: number;
  defaultTimezone?: "utc" | "local";
  preparedStatements?: boolean;
  insertReturning?: boolean;
  advisoryLocks?: boolean | string;
  foreignKeys?: boolean;
}

export interface SQLite3Config extends TrailsAdapterOptions {
  adapter?: string;
  database?: string;
  readonly?: boolean;
  flags?: number;
  pragmas?: Record<string, string | number | boolean>;
  strict?: boolean;
  timeout?: number | string | false;
  retries?: number | string | false;
  driverOptions?: Record<string, unknown>;
}

export interface MysqlAdapterOptions extends TrailsAdapterOptions {
  host?: string;
  port?: number;
  socket?: string;
  user?: string;
  username?: string;
  password?: string;
  database?: string;
  uri?: string;
  pass?: string;
  hostname?: string;
  dbname?: string;
  db?: string;
  sock?: string;
  sslMode?: string | number;
  sslkey?: string;
  sslcert?: string;
  sslca?: string;
  sslcapath?: string;
  sslcipher?: string;
  sslverify?: boolean;
  connectTimeout?: number;
  writeTimeout?: number;
  reconnect?: boolean;
  localInfile?: boolean;
  secureAuth?: boolean;
  initCommand?: string;
  defaultFile?: string;
  defaultGroup?: string;
  defaultAuth?: string;
  enableCleartextPlugin?: boolean;
  automaticClose?: boolean;
  connectAttrs?: Record<string, unknown>;
  flags?: number | string[];
  strict?: boolean | ":default";
  waitTimeout?: number | string;
  readTimeout?: number;
  encoding?: string;
  collation?: string;
  variables?: Record<string, string | number | boolean | null | ":default">;
}

export interface PostgreSQLAdapterOptions extends TrailsAdapterOptions {
  minMessages?: string;
  variables?: Record<string, string | number | boolean | null | ":default">;
}

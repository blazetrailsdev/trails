import { NotImplementedError } from "../errors.js";
import { ActiveRecord, ConnectionAdapters } from "../namespaces.js";
import type { AbstractAdapter } from "../connection-adapters/abstract-adapter.js";
export interface DatabaseConfigOptions {
  adapter?: string;
  database?: string;
  host?: string;
  port?: number | string;
  socket?: string;
  username?: string;
  password?: string;
  encoding?: string;
  pool?: number | string | null;
  minThreads?: number | string;
  maxConnections?: number | string | null;
  minConnections?: number | string;
  maxAge?: number | string | null;
  keepalive?: number | string | boolean | null;
  maxThreads?: number | string;
  checkoutTimeout?: number | string;
  idleTimeout?: number | string | null;
  reapingFrequency?: number | string | null;
  queryCache?: boolean | "unlimited" | number | null;
  migrationsPaths?: string | string[];
  schemaCachePath?: string;
  schemaDump?: string | false | null;
  databaseTasks?: boolean;
  useMetadataTable?: boolean;
  seeds?: boolean | null;
  url?: string;
  replicaOf?: string;
  replica?: boolean;
  [key: string]: unknown;
}

export class DatabaseConfig<A extends typeof AbstractAdapter = typeof AbstractAdapter> {
  readonly envName: string;
  readonly name: string;
  #adapterClass: A | null;

  constructor(envName: string, name: string) {
    this.envName = envName;
    this.name = name;
    this.#adapterClass = null;
  }

  adapterClass(): A {
    return (this.#adapterClass ||= ConnectionAdapters.resolve(this.adapter) as A);
  }

  inspect(): string {
    return `#<${this.constructor.name} env_name=${this.envName} name=${this.name} adapter_class=${this.adapterClass().name}>`;
  }

  newConnection(): unknown {
    return new (this.adapterClass())(
      (this as unknown as { configurationHash: DatabaseConfigOptions }).configurationHash,
    );
  }

  validateBang(): true {
    if (this.adapter != null) this.adapterClass();

    return true;
  }

  get host(): string | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get database(): string | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  set _database(database: string) {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get adapter(): string | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get minConnections(): number {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get maxConnections(): number | null {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get minThreads(): number {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get maxThreads(): number {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get maxQueue(): number {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get queryCache(): unknown {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get checkoutTimeout(): number {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get reapingFrequency(): number | null {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get idleTimeout(): number | null {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get replica(): boolean | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get migrationsPaths(): string | string[] | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get forCurrentEnv(): boolean {
    return this.envName === ActiveRecord.ConnectionHandling.DEFAULT_ENV();
  }

  get schemaCachePath(): string | undefined {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get useMetadataTable(): boolean {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }

  get seeds(): boolean | null {
    // @nie disposition=TODO
    throw new NotImplementedError();
  }
}

Object.defineProperty(DatabaseConfig, "name", {
  value: "ActiveRecord::DatabaseConfigurations::DatabaseConfig",
});

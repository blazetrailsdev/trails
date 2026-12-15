import { File } from "@blazetrails/ruby-compat/file";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ActiveRecord } from "../namespaces.js";
import { deprecator } from "../deprecator.js";
import { DatabaseConfig, type DatabaseConfigOptions } from "./database-config.js";
import type { AbstractAdapter } from "../connection-adapters/abstract-adapter.js";
import { schemaFormat } from "../active-record.js";
import type { SchemaFormat } from "../tasks/database-tasks.js";

export class HashConfig<
  A extends typeof AbstractAdapter = typeof AbstractAdapter,
> extends DatabaseConfig<A> {
  protected _configurationHash: DatabaseConfigOptions;

  constructor(envName: string, name: string, configurationHash: DatabaseConfigOptions = {}) {
    super(envName, name);
    this._configurationHash = Object.freeze({ ...configurationHash });
    this.validateConfigurationBang();
  }

  get configurationHash(): DatabaseConfigOptions {
    return this._configurationHash;
  }

  override get replica(): boolean | undefined {
    return this.configurationHash.replica;
  }

  override get migrationsPaths(): string | string[] | undefined {
    return this.configurationHash.migrationsPaths;
  }

  override get host(): string | undefined {
    return this.configurationHash.host;
  }

  get socket(): string | undefined {
    return this.configurationHash.socket;
  }

  override get database(): string | undefined {
    return this.configurationHash.database;
  }

  /** @internal */
  override set _database(database: string) {
    this._configurationHash = Object.freeze({ ...this.configurationHash, database });
  }

  override get maxConnections(): number | null {
    const maxConnections = fetch<unknown>(
      this.configurationHash as Record<string, unknown>,
      "maxConnections",
      block(() => fetch<unknown>(this.configurationHash as Record<string, unknown>, "pool", 5)),
    );
    const value = maxConnections == null ? null : toInt(maxConnections);
    if (value != null && value >= 0) return value;
    return null;
  }

  override get minConnections(): number {
    const minConnections: unknown = this.configurationHash.minConnections;
    return toInt(minConnections == null || minConnections === false ? 0 : minConnections);
  }

  /** @deprecated */
  get pool(): number | null {
    deprecator().deprecationWarning("pool", ":maxConnections");
    return this.maxConnections;
  }

  override get minThreads(): number {
    return toInt(this.configurationHash.minThreads ?? 0);
  }

  override get maxThreads(): number {
    return toInt(
      this.configurationHash.maxThreads ?? Math.min(Math.max(this.maxConnections ?? 5, 0), 5),
    );
  }

  get maxAge(): number {
    const v = this.configurationHash.maxAge == null ? null : toInt(this.configurationHash.maxAge);
    if (v != null && v > 0) {
      return v;
    } else {
      return Infinity;
    }
  }

  override get queryCache(): unknown {
    return this.configurationHash.queryCache;
  }

  override get maxQueue(): number {
    return this.maxThreads * 4;
  }

  override get checkoutTimeout(): number {
    return toFloat(this.configurationHash.checkoutTimeout ?? 5);
  }

  override get reapingFrequency(): number | null {
    const raw = fetch<unknown>(
      this.configurationHash as Record<string, unknown>,
      "reapingFrequency",
      this.defaultReapingFrequency(),
    );
    return raw == null ? null : toFloat(raw);
  }

  override get idleTimeout(): number | null {
    const timeout = toFloat(
      fetch<unknown>(this.configurationHash as Record<string, unknown>, "idleTimeout", 300),
    );
    return timeout > 0 ? timeout : null;
  }

  get keepalive(): number | null {
    const keepalive = this.configurationHash.keepalive;
    switch (keepalive) {
      case false:
        return null;
      case null:
      case undefined:
      case true:
        return 600.0;
      default: {
        const value = toFloat(keepalive);
        return value > 0.0 ? value : null;
      }
    }
  }

  override get adapter(): string | undefined {
    return this.configurationHash.adapter;
  }

  override get schemaCachePath(): string | undefined {
    return this.configurationHash.schemaCachePath;
  }

  defaultSchemaCachePath(dbDir: string = "db"): string {
    if (this.isPrimary()) {
      return File.join(dbDir, "schema_cache.yml");
    } else {
      return File.join(dbDir, `${this.name}_schema_cache.yml`);
    }
  }

  lazySchemaCachePath(): string {
    return this.schemaCachePath ?? this.defaultSchemaCachePath();
  }

  isPrimary(): boolean {
    return ActiveRecord.Base.configurations().isPrimary(this.name);
  }

  override get seeds(): boolean | null {
    return fetch<boolean | null>(
      this.configurationHash as Record<string, unknown>,
      "seeds",
      this.isPrimary(),
    );
  }

  schemaDump(format: SchemaFormat = this.schemaFormat()): string | null {
    if ("schemaDump" in this.configurationHash) {
      const config = this.configurationHash.schemaDump;
      if (rtest(config)) {
        return config;
      }
      return null;
    } else if (this.isPrimary()) {
      return this.schemaFileType(format);
    } else {
      return `${this.name}_${this.schemaFileType(format)}`;
    }
  }

  schemaFormat(): SchemaFormat {
    const format = fetch<SchemaFormat>(
      this.configurationHash as Record<string, unknown>,
      "schemaFormat",
      schemaFormat(),
    );
    if (!["ts", "js", "sql"].includes(format)) throw new RuntimeError("Invalid schema format");
    return format;
  }

  databaseTasks(): boolean {
    return (
      !this.replica &&
      !!fetch<unknown>(this.configurationHash as Record<string, unknown>, "databaseTasks", true)
    );
  }

  override get useMetadataTable(): boolean {
    return fetch<boolean>(
      this.configurationHash as Record<string, unknown>,
      "useMetadataTable",
      true,
    );
  }

  private schemaFileType(format: string): string | null {
    switch (format) {
      case "ts":
      case "js":
        return `schema.${format}`;
      case "sql":
        return "structure.sql";
      default:
        return null;
    }
  }

  private defaultReapingFrequency(): number {
    return Math.min(
      ...[20, this.idleTimeout, this.maxAge, this.keepalive].filter((x): x is number => x != null),
    );
  }

  private validateConfigurationBang(): void {
    const configurationHash = this.configurationHash;
    if (rtest(configurationHash.pool) && rtest(configurationHash.maxConnections)) {
      const poolVal = toInt(configurationHash.pool);
      const maxConnVal = toInt(configurationHash.maxConnections);

      if (poolVal !== maxConnVal) {
        throw new RuntimeError(
          `Ambiguous configuration: 'pool' (${poolVal}) and 'max_connections' (${maxConnVal}) are set to different values. Prefer just 'max_connections'.`,
        );
      }
    }

    if (rtest(configurationHash.pool) && rtest(configurationHash.minConnections)) {
      throw new RuntimeError(
        "Ambiguous configuration: when setting 'min_connections', use 'max_connections' instead of 'pool'.",
      );
    }
  }
}

Object.defineProperty(HashConfig, "name", {
  value: "ActiveRecord::DatabaseConfigurations::HashConfig",
});

function toInt(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
  }
  const match = String(value).match(/^\s*[+-]?\d+/);
  if (!match) return 0;
  const n = Number(match[0]);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toFloat(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  const match = String(value).match(/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
  if (!match) return 0;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : 0;
}

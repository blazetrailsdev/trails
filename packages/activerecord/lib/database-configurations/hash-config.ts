import { File } from "@blazetrails/ruby-compat/file";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ActiveRecord } from "../namespaces.js";
import { DatabaseConfig, type DatabaseConfigOptions } from "./database-config.js";
import { schemaFormat } from "../active-record.js";
import type { SchemaFormat } from "../tasks/database-tasks.js";

export class HashConfig extends DatabaseConfig {
  protected _configurationHash: DatabaseConfigOptions;

  constructor(envName: string, name: string, configurationHash: DatabaseConfigOptions = {}) {
    super(envName, name);
    this._configurationHash = Object.freeze({ ...configurationHash });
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

  /** @deprecated */
  override get pool(): number {
    return toInt(this.configurationHash.pool ?? 5);
  }

  override get minConnections(): number {
    return toInt(this.configurationHash.minConnections ?? 0);
  }

  override get minThreads(): number {
    return toInt(this.configurationHash.minThreads ?? 0);
  }

  override get maxThreads(): number {
    return toInt(this.configurationHash.maxThreads ?? this.pool);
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
      60,
    );
    return raw == null ? null : toFloat(raw);
  }

  override get idleTimeout(): number | null {
    const timeout = toFloat(
      fetch<unknown>(this.configurationHash as Record<string, unknown>, "idleTimeout", 300),
    );
    return timeout > 0 ? timeout : null;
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
    const format = ((this.configurationHash as Record<string, unknown>).schemaFormat ??
      schemaFormat()) as SchemaFormat;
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

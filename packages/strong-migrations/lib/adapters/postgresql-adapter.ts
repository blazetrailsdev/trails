import type { CheckConstraintDefinition } from "@blazetrails/activerecord/connection-adapters/abstract/schema-definitions.js";
import type { Column } from "@blazetrails/activerecord/connection-adapters/column.js";
import type { PostgreSQLAdapter as ConnectionAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";
import { squish, type Duration } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { StrongMigrations, type Timeout } from "../namespaces.js";
import { AbstractAdapter, type ColumnTypeOptions } from "./abstract-adapter.js";

export class PostgreSQLAdapter extends AbstractAdapter {
  private _version?: InstanceType<typeof Gem.Version>;

  override name(): string {
    return "PostgreSQL";
  }

  override minVersion(): string {
    return "15";
  }

  async serverVersion(): Promise<InstanceType<typeof Gem.Version>> {
    return (this._version ??= await this.targetVersion(
      StrongMigrations.targetPostgresqlVersion,
      async () => {
        const row = (await this.selectAll("SHOW server_version_num")).first()!;
        const version = Number(toI(row["server_version_num"]));
        return `${Math.floor(version / 10000)}.${version % 10000}`;
      },
    ));
  }

  override async setStatementTimeout(timeout: Timeout): Promise<void> {
    await this.setTimeout("statement_timeout", timeout);
  }

  override async setTransactionTimeout(timeout: Timeout): Promise<void> {
    if ((await this.serverVersion()).compare(new Gem.Version("17"))! >= 0) {
      await this.setTimeout("transaction_timeout", timeout);
    }
  }

  override async setLockTimeout(timeout: Timeout): Promise<void> {
    await this.setTimeout("lock_timeout", timeout);
  }

  override async checkLockTimeout(limit: number | Duration): Promise<void> {
    const connection = await this.connection();
    const row = (await connection.selectAll("SHOW lock_timeout")).first()!;
    const lockTimeout = String(row["lock_timeout"]);
    const lockTimeoutSec = this.timeoutToSec(lockTimeout);
    if (lockTimeoutSec === 0) {
      warn("[strong_migrations] DANGER: No lock timeout set");
    } else if (lockTimeoutSec > toF(limit)) {
      warn(
        `[strong_migrations] DANGER: Lock timeout is longer than ${limit} seconds: ${lockTimeout}`,
      );
    }
  }

  async analyzeTable(table: string): Promise<void> {
    const connection = await this.connection();
    await connection.execute(`ANALYZE ${connection.quoteTableName(String(table))}`);
  }

  override isAddColumnDefaultSafe(): boolean {
    return true;
  }

  override async isChangeTypeSafe(
    table: string,
    column: string,
    type: string,
    options: ColumnTypeOptions,
    existingColumn: Column,
    existingType: string,
  ): Promise<boolean> {
    let safe = false;

    switch (type) {
      case "string":
        switch (existingType) {
          case "character varying":
            safe =
              options.limit == null ||
              (existingColumn.limit != null && options.limit >= existingColumn.limit);
            break;
          case "text":
            safe = options.limit == null;
            break;
          case "citext":
            safe = options.limit == null && !(await this.isIndexed(table, column));
            break;
        }
        break;
      case "text":
        safe =
          ["character varying", "text"].includes(existingType) ||
          (existingType === "citext" && !(await this.isIndexed(table, column)));
        break;
      case "citext":
        safe =
          ["character varying", "text"].includes(existingType) &&
          !(await this.isIndexed(table, column));
        break;
      case "varbit":
        break;
      case "numeric":
      case "decimal":
        safe =
          ["numeric", "decimal"].includes(existingType) &&
          ((options.precision == null && options.scale == null) ||
            (options.precision != null &&
              existingColumn.precision != null &&
              options.precision >= existingColumn.precision &&
              (options.scale ?? null) === (existingColumn.scale ?? null)));
        break;
      case "datetime":
      case "timestamp":
      case "timestamptz": {
        const precision = (type === "datetime" ? options.precision : options.limit) ?? 6;
        const existingPrecision = existingColumn.limit ?? existingColumn.precision ?? 6;

        const typeMap: Record<string, string> = {
          timestamp: "timestamp without time zone",
          timestamptz: "timestamp with time zone",
        };
        const maybeSafe =
          Object.values(typeMap).includes(existingType) && precision >= existingPrecision;

        if (maybeSafe) {
          let newType = type === "datetime" ? await this.datetimeType() : type;

          newType = typeMap[newType] ?? newType;

          safe = newType === existingType || ["UTC", "Etc/UTC"].includes(await this.timeZone());
        }
        break;
      }
      case "time": {
        const precision = options.precision ?? options.limit ?? 6;
        const existingPrecision = existingColumn.precision ?? existingColumn.limit ?? 6;

        safe = existingType === "time without time zone" && precision >= existingPrecision;
        break;
      }
      case "timetz":
        break;
      case "interval": {
        const precision = options.precision ?? options.limit ?? 6;
        const existingPrecision = existingColumn.precision ?? existingColumn.limit ?? 6;

        safe = existingType === "interval" && precision >= existingPrecision;
        break;
      }
      case "inet":
        safe = existingType === "cidr";
        break;
    }

    return safe;
  }

  async isWritesBlocked(): Promise<boolean> {
    const query = `
      SELECT
        relation::regclass::text
      FROM
        pg_locks
      WHERE
        mode IN ('ShareRowExclusiveLock', 'AccessExclusiveLock') AND
        pid = pg_backend_pid()
    `;
    return (await this.selectAll(squish(query))).rows.length > 0;
  }

  async isDefaultVolatile(default_: unknown): Promise<boolean> {
    const connection = await this.connection();
    const name = String(default_).replace(/\(\)$/, "");
    const rows = (
      await this.selectAll(
        `SELECT provolatile FROM pg_proc WHERE proname = ${connection.quote(name)}`,
      )
    ).toArray();
    return rows.length === 0 || rows.some((r) => r["provolatile"] === "v");
  }

  override autoIncrementingTypes(): string[] {
    return ["primary_key", "serial", "bigserial"];
  }

  override maxConstraintNameLength(): number {
    return 63;
  }

  async constraints(table: string, column: string): Promise<CheckConstraintDefinition[]> {
    const connection = await this.connection();
    return (await connection.checkConstraints(table)).filter((c) =>
      new RegExp(`\\b${regexpEscape(String(column))}\\b`).test(c.expression),
    );
  }

  async isPartitionedTable(table: string): Promise<boolean> {
    const connection = await this.connection();
    return (
      (
        await this.selectAll(
          `SELECT 1 FROM pg_class WHERE oid = to_regclass(${connection.quote(connection.quoteTableName(table))}) AND relkind = 'p'`,
        )
      ).rows.length > 0
    );
  }

  /** @internal */
  private async setTimeout(setting: string, timeout: Timeout): Promise<void> {
    if (typeof timeout !== "string") timeout = Math.ceil(toF(timeout) * 1000);

    const connection = await this.connection();
    await this.selectAll(`SET ${setting} TO ${connection.quote(timeout)}`);
  }

  /** @internal */
  private timeoutToSec(timeout: string): number {
    const units = {
      us: 0.001,
      ms: 1,
      s: 1000,
      min: 1000 * 60,
      h: 1000 * 60 * 60,
      d: 1000 * 60 * 60 * 24,
    };
    let timeoutMs = Number(toI(timeout));
    for (const [k, v] of Object.entries(units)) {
      if (timeout.endsWith(k)) {
        timeoutMs *= v;
        break;
      }
    }
    return timeoutMs / 1000;
  }

  /** @internal */
  private async isIndexed(table: string, column: string): Promise<boolean> {
    const connection = await this.connection();
    return (await connection.indexes(table)).some((i) => i.columns.includes(String(column)));
  }

  /** @internal */
  private async datetimeType(): Promise<string> {
    const connection = (await this.connection()) as ConnectionAdapter;
    const klass = connection.constructor as typeof ConnectionAdapter;
    const key = klass.datetimeType;

    return fetch(fetch<Record<string, unknown>>(klass.NATIVE_DATABASE_TYPES, key), "name");
  }

  /** @internal */
  private async timeZone(): Promise<string> {
    return String((await this.selectAll("SHOW timezone")).first()!["TimeZone"]);
  }
}

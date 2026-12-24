import type { Column } from "@blazetrails/activerecord/connection-adapters/column.js";
import { Duration } from "@blazetrails/activesupport";
import type { Gem } from "@blazetrails/ruby-compat/gem";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { StrongMigrations, type Timeout } from "../namespaces.js";
import { AbstractAdapter, type ColumnTypeOptions } from "./abstract-adapter.js";

export class MySQLAdapter extends AbstractAdapter {
  protected _serverVersion?: InstanceType<typeof Gem.Version>;

  override name(): string {
    return "MySQL";
  }

  override minVersion(): string {
    return "8.4";
  }

  async serverVersion(): Promise<InstanceType<typeof Gem.Version>> {
    return (this._serverVersion ??= await this.targetVersion(
      StrongMigrations.targetMysqlVersion,
      async () => {
        const row = (await this.selectAll("SELECT VERSION()")).first()!;
        return String(row["VERSION()"]).split("-")[0];
      },
    ));
  }

  override async setStatementTimeout(timeout: Timeout): Promise<void> {
    const connection = await this.connection();
    await this.selectAll(
      `SET max_execution_time = ${connection.quote(Math.ceil(toF(timeout) * 1000))}`,
    );
  }

  override async setLockTimeout(timeout: Timeout): Promise<void> {
    if (timeout instanceof Duration) timeout = timeout.value;

    const connection = await this.connection();
    await this.selectAll(`SET lock_wait_timeout = ${connection.quote(timeout)}`);
  }

  override async checkLockTimeout(limit: number | Duration): Promise<void> {
    const connection = await this.connection();
    const row = (await connection.selectAll("SHOW VARIABLES LIKE 'lock_wait_timeout'")).first()!;
    const lockTimeout = row["Value"];
    if (toI(lockTimeout) > toF(limit)) {
      warn(
        `[strong_migrations] DANGER: Lock timeout is longer than ${limit} seconds: ${lockTimeout}`,
      );
    }
  }

  async analyzeTable(table: string): Promise<void> {
    const connection = await this.connection();
    await connection.execute(`ANALYZE TABLE ${connection.quoteTableName(String(table))}`);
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
      case "string": {
        const limit = options.limit ?? 255;
        if (["varchar"].includes(existingType) && limit >= existingColumn.limit!) {
          const connection = await this.connection();
          const sql = `SELECT cs.MAXLEN
FROM INFORMATION_SCHEMA.CHARACTER_SETS cs
INNER JOIN INFORMATION_SCHEMA.COLUMNS c ON c.CHARACTER_SET_NAME = cs.CHARACTER_SET_NAME
WHERE c.TABLE_SCHEMA = database() AND
c.TABLE_NAME = ${connection.quote(table)} AND
c.COLUMN_NAME = ${connection.quote(column)}
`;
          const row = (await connection.selectAll(sql)).first();
          if (row) {
            const threshold = Math.floor(255 / Number(row["MAXLEN"]));
            safe = limit <= threshold || existingColumn.limit! > threshold;
          } else {
            warn("[strong_migrations] Could not determine charset");
          }
        }
      }
    }

    return safe;
  }

  async isStrictMode(): Promise<boolean> {
    const sqlModes = await this.sqlModes();
    return sqlModes.includes("STRICT_ALL_TABLES") || sqlModes.includes("STRICT_TRANS_TABLES");
  }

  override rewriteBlocks(): string {
    return "writes";
  }

  override maxConstraintNameLength(): number {
    return 64;
  }

  /** @internal */
  private async sqlModes(): Promise<string[]> {
    if (StrongMigrations.targetSqlMode != null && StrongMigrations.isDeveloperEnv()) {
      return StrongMigrations.targetSqlMode.split(",");
    } else {
      const row = (await this.selectAll("SELECT @@SESSION.sql_mode")).first()!;
      return String(row["@@SESSION.sql_mode"]).split(",");
    }
  }
}

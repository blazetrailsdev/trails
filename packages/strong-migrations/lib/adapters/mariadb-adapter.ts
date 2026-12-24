import { Duration } from "@blazetrails/activesupport";
import type { Gem } from "@blazetrails/ruby-compat/gem";
import { StrongMigrations, type Timeout } from "../namespaces.js";
import { MySQLAdapter } from "./mysql-adapter.js";

export class MariaDBAdapter extends MySQLAdapter {
  override name(): string {
    return "MariaDB";
  }

  override minVersion(): string {
    return "10.11";
  }

  override async serverVersion(): Promise<InstanceType<typeof Gem.Version>> {
    return (this._serverVersion ??= await this.targetVersion(
      StrongMigrations.targetMariadbVersion,
      async () => {
        const row = (await this.selectAll("SELECT VERSION()")).first()!;
        return String(row["VERSION()"]).split("-")[0];
      },
    ));
  }

  override async setStatementTimeout(timeout: Timeout): Promise<void> {
    if (timeout instanceof Duration) timeout = timeout.value;

    const connection = await this.connection();
    await this.selectAll(`SET max_statement_time = ${connection.quote(timeout)}`);
  }

  override isAddColumnDefaultSafe(): boolean {
    return true;
  }
}

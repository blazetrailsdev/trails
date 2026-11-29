import { Migration } from "@blazetrails/activerecord";

export class ChangeActiveToStatusOnUsers extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addColumn("users", "status", "integer", { default: 0, null: false });

    await this.reversible(async (dir) => {
      await dir.up(async () => {
        await this.execute("UPDATE users SET status = 1 WHERE active = 0");
      });
    });

    await this.removeColumn("users", "active", "boolean");
  }
}

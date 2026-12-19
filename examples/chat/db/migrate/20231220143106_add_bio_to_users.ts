import { Migration } from "@blazetrails/activerecord";

export class AddBioToUsers extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.changeTable("users", async (t) => {
      await t.text("bio");
    });
  }
}

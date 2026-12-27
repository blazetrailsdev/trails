import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateMembers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("members", (t) => {
      t.string("email", { null: false, default: "" });

      t.datetime("remember_created_at");
      t.string("remember_token", { limit: 20 });

      t.timestamps({ null: false });
    });

    await this.addIndex("members", "email", { unique: true });
  }
}

import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("users", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.timestamps({ null: false });
    });

    await this.addIndex("users", "email", { unique: true });
  }
}

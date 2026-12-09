import { Migration } from "@blazetrails/activerecord";

export class CreateBans extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("bans", (t) => {
      t.references("user", { null: false, foreignKey: true });
      t.string("ip_address", { null: false });
      t.timestamps();
    });

    await this.addIndex("bans", "ip_address");
  }
}

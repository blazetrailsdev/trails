import { Migration } from "@blazetrails/activerecord";

export class CreateReaders extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("readers", (t) => {
      t.string("name", { null: false });
      t.text("bio");
      t.timestamps();
    });
    await this.addIndex("readers", "name", { unique: true });
  }
}

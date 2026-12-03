import { Migration } from "@blazetrails/activerecord";

export class CreateShelvings extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("shelvings", (t) => {
      t.references("reader", { null: false, foreignKey: true });
      t.references("book", { null: false, foreignKey: true });
      t.string("shelf", { null: false });
      t.timestamps();
    });
    await this.addIndex("shelvings", ["reader_id", "book_id"], { unique: true });
  }
}

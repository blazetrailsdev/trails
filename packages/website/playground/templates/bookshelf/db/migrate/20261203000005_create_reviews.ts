import { Migration } from "@blazetrails/activerecord";

export class CreateReviews extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("reviews", (t) => {
      t.references("book", { null: false, foreignKey: true });
      t.references("reader", { null: false, foreignKey: true });
      t.integer("rating", { null: false });
      t.text("body");
      t.timestamps();
    });
    await this.addIndex("reviews", ["book_id", "reader_id"], { unique: true });
  }
}

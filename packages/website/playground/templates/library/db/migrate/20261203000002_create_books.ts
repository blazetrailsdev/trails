import { Migration } from "@blazetrails/activerecord";

export class CreateBooks extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("books", (t) => {
      t.references("author", { null: false, foreignKey: true });
      t.references("genre", { null: false, foreignKey: true });
      t.string("title", { null: false });
      t.integer("published_year", { null: false });
      t.integer("gutenberg_id", { null: false });
      t.text("description");
      t.integer("reviews_count", { default: 0, null: false });
      t.float("average_rating");
      t.timestamps();
    });
    await this.addIndex("books", "gutenberg_id", { unique: true });
  }
}

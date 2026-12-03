import { Migration } from "@blazetrails/activerecord";

export class CreateGenres extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("genres", (t) => {
      t.string("name", { null: false });
      t.integer("books_count", { default: 0, null: false });
      t.timestamps();
    });
    await this.addIndex("genres", "name", { unique: true });
  }
}

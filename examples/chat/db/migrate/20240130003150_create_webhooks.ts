import { Migration } from "@blazetrails/activerecord";

export class CreateWebhooks extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("webhooks", (t) => {
      t.references("user", { null: false, foreignKey: true });
      t.string("url");

      t.timestamps();
    });
  }
}

import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddWidget extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.createTable("widgets", {}, (t) => {
      t.string("name");
      t.belongsTo("user");
    });
  }
}

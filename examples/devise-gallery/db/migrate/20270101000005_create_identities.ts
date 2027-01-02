import { Migration } from "@blazetrails/activerecord";

export class CreateIdentities extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.createTable("identities", (t) => {
      t.references("everything", { null: false, foreignKey: true });
      t.string("provider", { null: false });
      t.string("uid", { null: false });
      t.string("email");

      t.timestamps();
    });
    await this.addIndex("identities", ["provider", "uid"], { unique: true });
    await this.execute(`
      INSERT INTO identities (everything_id, provider, uid, email, created_at, updated_at)
      SELECT id, provider, uid, email, created_at, updated_at FROM everythings
      WHERE provider IS NOT NULL AND uid IS NOT NULL
    `);

    await this.removeIndex("everythings", ["provider", "uid"]);
    await this.removeColumn("everythings", "provider");
    await this.removeColumn("everythings", "uid");
    await this.addColumn("everythings", "has_generated_password", "boolean", {
      null: false,
      default: false,
    });
  }

  /** Keeps one login for each account, which is all that the two columns can hold. */
  async down(): Promise<void> {
    await this.removeColumn("everythings", "has_generated_password");
    await this.addColumn("everythings", "provider", "string");
    await this.addColumn("everythings", "uid", "string");
    await this.addIndex("everythings", ["provider", "uid"], { unique: true });
    for (const column of ["provider", "uid"]) {
      await this.execute(`
        UPDATE everythings SET ${column} =
          (SELECT ${column} FROM identities WHERE everything_id = everythings.id ORDER BY id LIMIT 1)
      `);
    }
    await this.dropTable("identities");
  }
}

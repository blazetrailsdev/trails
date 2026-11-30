import { Migration } from "@blazetrails/activerecord";

export class AlterUsersSetPasswordDigestNotNull extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.execute(`
      update users set password_digest = '' where password_digest is null;
    `);

    await this.changeColumnNull("users", "password_digest", false);
  }
}

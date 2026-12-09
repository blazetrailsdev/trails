import { Migration } from "@blazetrails/activerecord";

export class AlterUsersAddBotToken extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addColumn("users", "bot_token", "string");
    await this.addIndex("users", "bot_token", { unique: true });

    await this.changeColumnNull("users", "password_digest", true);
  }
}

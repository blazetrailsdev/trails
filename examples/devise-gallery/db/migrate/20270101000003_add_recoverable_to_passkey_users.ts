import { Migration } from "@blazetrails/activerecord";

export class AddRecoverableToPasskeyUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("passkey_users", "reset_password_token", "string");
    await this.addColumn("passkey_users", "reset_password_sent_at", "datetime");
    await this.addIndex("passkey_users", "reset_password_token", { unique: true });
  }
}

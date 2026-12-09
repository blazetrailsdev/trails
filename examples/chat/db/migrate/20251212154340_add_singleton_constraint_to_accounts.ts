import { Migration } from "@blazetrails/activerecord";

export class AddSingletonConstraintToAccounts extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addColumn("accounts", "singleton_guard", "integer", { default: 0, null: false });
    await this.addIndex("accounts", "singleton_guard", { unique: true });
  }
}

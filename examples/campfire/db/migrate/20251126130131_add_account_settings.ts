import { Migration } from "@blazetrails/activerecord";

export class AddAccountSettings extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addColumn("accounts", "settings", "json");
  }
}

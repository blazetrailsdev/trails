import { Migration } from "@blazetrails/activerecord";

export class AddOptionsToUsers extends Migration.get(7.0) {
  async change(): Promise<void> {
    await this.addColumn("users", "options", "json");
  }
}

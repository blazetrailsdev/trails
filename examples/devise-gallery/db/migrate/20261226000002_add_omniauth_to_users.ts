import { Migration } from "@blazetrails/activerecord";

export class AddOmniauthToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "provider", "string");
    await this.addColumn("users", "uid", "string");
    await this.addIndex("users", ["provider", "uid"], { unique: true });
  }
}

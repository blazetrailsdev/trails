import { Migration } from "@blazetrails/activerecord";

export class RemoveOwnerRole extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.execute("update users set role = 1 where role = 2");
  }
}

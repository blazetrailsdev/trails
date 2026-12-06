import { Migration } from "@blazetrails/activerecord";

export class RemoveInitialsFromPeople extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.removeColumn("people", "initials", "string");
  }
}

import { Migration } from "@blazetrails/activerecord";

export class AddRoomIdAndUpdatedAtIndexToMessages extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addIndex("messages", ["room_id", "updated_at"], { ifNotExists: true });
  }
}

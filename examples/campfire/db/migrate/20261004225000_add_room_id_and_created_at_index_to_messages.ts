import { Migration } from "@blazetrails/activerecord";

export class AddRoomIdAndCreatedAtIndexToMessages extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.addIndex("messages", ["room_id", "created_at"], { ifNotExists: true });
  }
}

import { Migration } from "@blazetrails/activerecord";

// This migration comes from active_storage (originally 20211119233751)
export class RemoveNotNullOnActiveStorageBlobsChecksum extends Migration.get(8.0) {
  async change(): Promise<void> {
    if (!(await this.tableExists("active_storage_blobs"))) return;

    await this.changeColumnNull("active_storage_blobs", "checksum", true);
  }
}

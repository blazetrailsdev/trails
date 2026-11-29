import { ActiveStorage } from "@blazetrails/activestorage";
import { Migration } from "@blazetrails/activerecord";

// This migration comes from active_storage (originally 20190112182829)
export class AddServiceNameToActiveStorageBlobs extends Migration.get(8.0) {
  async up(): Promise<void> {
    if (!(await this.tableExists("active_storage_blobs"))) return;

    if (!(await this.columnExists("active_storage_blobs", "service_name"))) {
      await this.addColumn("active_storage_blobs", "service_name", "string");

      const configuredService = ActiveStorage.Blob!.service.name;
      if (configuredService) {
        await ActiveStorage.Blob!.unscoped().updateAll({ service_name: configuredService });
      }

      await this.changeColumn("active_storage_blobs", "service_name", "string", { null: false });
    }
  }

  async down(): Promise<void> {
    if (!(await this.tableExists("active_storage_blobs"))) return;

    await this.removeColumn("active_storage_blobs", "service_name");
  }
}

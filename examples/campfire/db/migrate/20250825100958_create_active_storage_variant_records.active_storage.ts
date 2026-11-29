import { Migration } from "@blazetrails/activerecord";
import { Trails } from "@blazetrails/trailties";

// This migration comes from active_storage (originally 20191206030411)
export class CreateActiveStorageVariantRecords extends Migration.get(8.0) {
  async change(): Promise<void> {
    if (!(await this.tableExists("active_storage_blobs"))) return;

    // Use Active Record's configured type for primary key
    await this.createTable(
      "active_storage_variant_records",
      { id: this.primaryKeyType(), ifNotExists: true },
      async (t) => {
        t.belongsTo("blob", { null: false, index: false, type: await this.blobsPrimaryKeyType() });
        t.string("variation_digest", { null: false });

        t.index(["blob_id", "variation_digest"], {
          name: "index_active_storage_variant_records_uniqueness",
          unique: true,
        });
        t.foreignKey("active_storage_blobs", { column: "blob_id" });
      },
    );
  }

  private primaryKeyType(): string {
    const config = Trails.configuration.generators;
    return (config.options[config.orm]?.["primaryKeyType"] as string | undefined) ?? "primary_key";
  }

  private async blobsPrimaryKeyType(): Promise<string> {
    const connection = this.connection;
    const pkeyName = await connection.primaryKey("active_storage_blobs");
    const pkeyColumn = (await connection.columns("active_storage_blobs")).find(
      (c) => c.name === pkeyName,
    )!;
    return pkeyColumn.isBigint() ? "bigint" : pkeyColumn.type;
  }
}

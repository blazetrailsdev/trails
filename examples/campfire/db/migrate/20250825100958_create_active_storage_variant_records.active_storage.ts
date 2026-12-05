import { TopLevel } from "@blazetrails/ruby-compat";
import { Migration } from "@blazetrails/activerecord";

export class CreateActiveStorageVariantRecords extends Migration.get(8.0) {
  async change(): Promise<void> {
    if (!(await this.tableExists("active_storage_blobs"))) return;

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
    const config = TopLevel.Trails!.configuration!.generators();
    return (
      (config.options.get(config.orm!())!.primaryKeyType as string | null | undefined) ??
      "primary_key"
    );
  }

  private async blobsPrimaryKeyType(): Promise<string> {
    const connection = await this.connection;
    const pkeyName = await connection.primaryKey("active_storage_blobs");
    const pkeyColumn = (await connection.columns("active_storage_blobs")).find(
      (c: { name: string }) => c.name === pkeyName,
    )!;
    return pkeyColumn.isBigint() ? "bigint" : pkeyColumn.type!;
  }
}

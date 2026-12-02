import "../../../constants.solid-queue-update-update-generator.generated.js";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { extend, include, type Included } from "@blazetrails/ruby-compat/include";
import {
  ActiveRecordMigration,
  Base,
  ClassMethods,
  Migration,
} from "@blazetrails/trailties/generators";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface UpdateGenerator
  extends Included<typeof Migration>, Included<typeof ActiveRecordMigration.Migration> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class UpdateGenerator extends Base {
  static {
    this.sourceRoot(
      File.expandPath("templates", decodeURIComponent(new URL(".", import.meta.url).pathname)),
    );

    this.classOption("database", {
      type: "string",
      aliases: ["--db"],
      default: "queue",
      desc: "The database that Solid Queue uses. Defaults to `queue`",
    });

    this.methodAdded("copyNewMigrations");
  }

  async copyNewMigrations(): Promise<void> {
    const sourceRoot = (await (this.constructor as typeof UpdateGenerator).sourceRoot())!;
    for (const migrationFile of await Dir.globAsync(File.join(sourceRoot, "db", "*.ts"))) {
      const name = File.basename(migrationFile);
      await this.migrationTemplate(File.join("db", name), File.join(this.dbMigratePath(), name), {
        skip: true,
      });
    }
  }
}
include(UpdateGenerator, ActiveRecordMigration.Migration);
extend(UpdateGenerator, ClassMethods);
extend(UpdateGenerator, ActiveRecordMigration.ClassMethods);

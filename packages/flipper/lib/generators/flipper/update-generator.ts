import "../../constants.flipper-update-generator.generated.js";
import { VERSION } from "@blazetrails/activerecord";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { extend, include, type Included } from "@blazetrails/ruby-compat/include";
import {
  ActiveRecordMigration,
  Base,
  ClassMethods,
  Migration,
} from "@blazetrails/trailties/generators";
import { TablePrefix } from "./table-prefix.js";

const __dir__ = decodeURIComponent(new URL(".", import.meta.url).pathname);

export interface UpdateGenerator
  extends
    Included<typeof Migration>,
    Included<typeof ActiveRecordMigration.Migration>,
    Included<typeof TablePrefix> {}

export class UpdateGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Flipper::Generators::UpdateGenerator" });
    include(this, ActiveRecordMigration.Migration);
    extend(this, ClassMethods);
    extend(this, ActiveRecordMigration.ClassMethods);
    include(this, TablePrefix);
  }

  static readonly TEMPLATES = File.join(__dir__, "templates/update");

  static {
    this.sourcePaths().push(this.TEMPLATES);
    this.methodAdded("updateMigrationFiles");
  }

  async updateMigrationFiles(): Promise<void> {
    const migrationTemplates = (
      await Dir.childrenAsync(File.join(UpdateGenerator.TEMPLATES, "migrations"))
    )
      .filter((templateFile) => templateFile.endsWith(".tt"))
      .sort();
    for (const templateFile of migrationTemplates) {
      let destinationFile = `${/^\d*_(.*)\.ts/.exec(templateFile)![1]}${this.ext()}`;
      destinationFile = this.prefixedMigrationFileName(destinationFile);
      await this.migrationTemplate(
        `migrations/${templateFile}`,
        File.join(this.dbMigratePath(), destinationFile),
        { skip: true },
      );
    }
  }

  /** @internal */
  private migrationVersion(): string {
    return `${VERSION.MAJOR}.${VERSION.MINOR}`;
  }
}

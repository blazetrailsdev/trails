import "../../constants.flipper-active-record-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { extend, include, type Included } from "@blazetrails/ruby-compat/include";
import { Trails } from "@blazetrails/trailties";
import { Base, ClassMethods, Migration } from "@blazetrails/trailties/generators";
import { Base as ActiveRecordGeneratorsBase } from "@blazetrails/trailties/generators/active-record";
import { TablePrefix } from "./table-prefix.js";

const __dir__ = decodeURIComponent(new URL(".", import.meta.url).pathname);

export interface ActiveRecordGenerator
  extends Included<typeof Migration>, Included<typeof TablePrefix> {}

export class ActiveRecordGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Flipper::Generators::ActiveRecordGenerator" });
    include(this, Migration);
    extend(this, ClassMethods);
    include(this, TablePrefix);
    this.sourcePaths().push(File.join(__dir__, "templates"));
    this.methodAdded("createMigrationFile");
  }

  static nextMigrationNumber(dirname: string): string {
    return ActiveRecordGeneratorsBase.nextMigrationNumber(dirname);
  }

  static migrationVersion(): string | undefined {
    if (this.isRequiresMigrationNumber()) {
      return `${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`;
    }
  }

  static isRequiresMigrationNumber(): boolean {
    return Trails.RAILS_VERSION.MAJOR >= 5;
  }

  /** @missingRailsArgs migration_template — PERMANENT */
  async createMigrationFile(): Promise<void> {
    const options = {
      migrationVersion: this.migrationVersion(),
    };
    const destination = File.join(
      "db/migrate",
      this.prefixedMigrationFileName(`create_flipper_tables${this.ext()}`),
    );
    await this.migrationTemplate("migration.ts", destination, options);
  }

  migrationVersion(): string | undefined {
    return (this.constructor as typeof ActiveRecordGenerator).migrationVersion();
  }
}

await ActiveRecordGenerator.desc("Generates migration for flipper tables");

import "../../constants.paper-trail-migration-generator.generated.js";
import { VERSION } from "@blazetrails/activerecord";
import { pluralize, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { extend, include, type Extended, type Included } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Base, ClassMethods, Migration } from "@blazetrails/trailties/generators";
import { Base as ActiveRecordGeneratorsBase } from "@blazetrails/trailties/generators/active-record";

export interface MigrationGenerator extends Included<typeof Migration> {
  get versionClassName(): string;
}

export class MigrationGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare ["constructor"]: typeof MigrationGenerator;
  /** @noRailsEquivalent PERMANENT */
  declare static migrationLookupAt: Extended<typeof ClassMethods>["migrationLookupAt"];
  /** @noRailsEquivalent PERMANENT */
  declare static isMigrationExists: Extended<typeof ClassMethods>["isMigrationExists"];
  /** @noRailsEquivalent PERMANENT */
  declare static currentMigrationNumber: Extended<typeof ClassMethods>["currentMigrationNumber"];

  static {
    include(this, Migration);
    extend(this, ClassMethods);
    this.argument("versionClassName", {
      type: "string",
      default: "Version",
      desc: "The name of the Version class (e.g., CommentVersion)",
    });
  }

  static nextMigrationNumber(dirname: string): string {
    return ActiveRecordGeneratorsBase.nextMigrationNumber(dirname);
  }

  /** @internal */
  protected async addPaperTrailMigration(
    template: string,
    extraOptions: Record<string, unknown> = {},
  ): Promise<void> {
    const migrationDir = File.expandPath("db/migrate");
    if (this.constructor.isMigrationExists(migrationDir, template)) {
      warn(`Migration already exists: ${template}`);
    } else {
      const templateFile = this.mapTemplateName(template);

      await this.migrationTemplate(`${templateFile}.ts`, `db/migrate/${template}${this.ext()}`, {
        migrationVersion: this.migrationVersion(),
        tableName: this.tableName(),
        versionClassName: this.versionClassName,
        ...extraOptions,
      });
    }
  }

  /**
   * @internal
   * @missingRailsArgs format — PERMANENT
   */
  protected migrationVersion(): string {
    return format("%d.%d", VERSION.MAJOR, VERSION.MINOR);
  }

  /** @internal */
  protected tableName(): string {
    return pluralize(underscore(this.versionClassName));
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  protected mapTemplateName(template: string): string {
    if (template.startsWith("create_")) {
      return "create_versions";
    } else if (template.startsWith("add_object_changes_to_")) {
      return "add_object_changes_to_versions";
    } else if (template.startsWith("update_")) {
      return "update_versions_for_item_subtype";
    } else {
      return template;
    }
  }
}

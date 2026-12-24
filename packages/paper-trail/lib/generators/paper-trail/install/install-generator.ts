import "../../../constants.paper-trail-install-install-generator.generated.js";
import { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { File } from "@blazetrails/ruby-compat/file";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { MigrationGenerator } from "../migration-generator.js";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends MigrationGenerator {
  static readonly MYSQL_ADAPTERS: readonly string[] = Object.freeze([
    "ActiveRecord::ConnectionAdapters::MysqlAdapter",
    "ActiveRecord::ConnectionAdapters::Mysql2Adapter",
  ]);

  /** @noRailsEquivalent PERMANENT */
  declare options: MigrationGenerator["options"] & { withChanges?: boolean; uuid?: boolean };

  static {
    Object.defineProperty(this, "name", { value: "PaperTrail::InstallGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.classOption("withChanges", {
      type: "boolean",
      default: false,
      desc: "Store changeset (diff) with each version",
    });
    this.classOption("uuid", {
      type: "boolean",
      default: false,
      desc: "Use uuid instead of bigint for item_id type (use only if tables use UUIDs)",
    });
    this.methodAdded("createInitializerFile");
    this.methodAdded("createMigrationFile");
    this.methodAdded("addTrailsImport");
  }

  /** @missingRailsArgs copy_file — PERMANENT */
  async createInitializerFile(): Promise<void> {
    await this.copyFile("paper-trail.ts.tt", "config/initializers/paper-trail.ts");
  }

  async createMigrationFile(): Promise<void> {
    await this.addPaperTrailMigration(`create_${this.tableName()}`, {
      itemTypeOptions: await this.itemTypeOptions(),
      versionsTableOptions: await this.versionsTableOptions(),
      itemIdTypeOptions: this.itemIdTypeOptions(),
      versionTablePrimaryKeyType: this.versionTablePrimaryKeyType(),
    });
    if (this.options.withChanges) {
      await this.addPaperTrailMigration(`add_object_changes_to_${this.tableName()}`);
    }
    await this.createInitializerFile();
  }

  /** @noRailsEquivalent PERMANENT */
  async addTrailsImport(): Promise<void> {
    const application = `config/application${this.ext()}`;
    const statement = 'import "@blazetrails/paper-trail/frameworks/trails.js";\n';
    const flag = /^import \{[^}]*\} from "@blazetrails\/trailties";\n/m;
    const path = File.expandPath(application, this.destinationRoot);
    const content = (await File.isExistAsync(path)) ? await File.readAsync(path) : "";
    if (flag.test(content) || content.includes(statement)) {
      await this.injectIntoFile(application, statement, { after: flag });
    } else {
      this.say(`Add this line to ${application}:\n\n  ${statement}`, "yellow");
    }
  }

  /** @internal */
  private itemIdTypeOptions(): string {
    return this.options.uuid ? "string" : "bigint";
  }

  /** @internal */
  private versionTablePrimaryKeyType(): string {
    if (this.options.uuid) {
      return ', id: "uuid"';
    } else {
      return "";
    }
  }

  /** @internal */
  private async itemTypeOptions(): Promise<string> {
    if (await this.isMysql()) {
      return ", { null: false, limit: 191 }";
    } else {
      return ", { null: false }";
    }
  }

  /** @internal */
  private async isMysql(): Promise<boolean> {
    return InstallGenerator.MYSQL_ADAPTERS.includes(
      rbModName((await ActiveRecordBase.connection)!.constructor)!,
    );
  }

  /** @internal */
  private async versionsTableOptions(): Promise<string> {
    if (await this.isMysql()) {
      return ', options: "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"';
    } else {
      return "";
    }
  }
}

await InstallGenerator.desc(
  "Generates (but does not run) a migration to add a versions table. " +
    "Can be customized by providing a Version class name. " +
    "See section 5.c. Generators in README.md for more information.",
);

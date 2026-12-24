import "../../../constants.paper-trail-update-item-subtype-update-item-subtype-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { MigrationGenerator } from "../migration-generator.js";

const __dir__ = import.meta.dirname;

export class UpdateItemSubtypeGenerator extends MigrationGenerator {
  /** @noRailsEquivalent PERMANENT */
  declare hints: string[];
  /** @noRailsEquivalent PERMANENT */
  declare options: MigrationGenerator["options"] & { versionClassName: string };

  static {
    Object.defineProperty(this, "name", { value: "PaperTrail::UpdateItemSubtypeGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.removeArgument("versionClassName");
    this.argument("hints", { type: "array", default: [], banner: "hint1 hint2" });
    this.classOption("versionClassName", {
      type: "string",
      default: "Version",
      aliases: ["-v"],
      desc: "The name of the Version class (e.g., CommentVersion)",
    });
    this.methodAdded("createMigrationFile");
  }

  async createMigrationFile(): Promise<void> {
    await this.addPaperTrailMigration(`update_${this.tableName()}_for_item_subtype`, {
      stiTypeOptions: this.options,
    });
  }

  override get versionClassName(): string {
    return this.options.versionClassName;
  }

  fullyQualifiedVersionClassName(): string {
    return this.versionClassName === "Version" ? "PaperTrail::Version" : this.versionClassName;
  }
}

await UpdateItemSubtypeGenerator.desc(
  "Generates (but does not run) a migration to update item_subtype for " +
    "STI entries in an existing versions table.",
);

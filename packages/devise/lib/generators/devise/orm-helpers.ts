import "../../constants.devise-orm-helpers.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { dasherize } from "@blazetrails/activesupport";

interface OrmHelpersHost {
  destinationRoot: string;
  fileName: string;
  classPath(): string[];
  dbMigratePath(): string;
  ext(): string;
  _modelPath?: string;
  modelPath(): string;
  migrationPath(): string;
}

export const OrmHelpers = {
  modelContents(): string {
    const buffer = `  static {
    // Include default devise modules. Others available are:
    // "confirmable", "lockable", "timeoutable", "trackable" and "omniauthable"
    this.devise("databaseAuthenticatable", "registerable",
                "recoverable", "rememberable", "validatable");
  }

`;
    return buffer;
  },

  /** @internal */
  async isModelExists(this: OrmHelpersHost): Promise<boolean> {
    return File.isExistAsync(File.join(this.destinationRoot, this.modelPath()));
  },

  /** @internal */
  async isMigrationExists(this: OrmHelpersHost, tableName: string): Promise<string | null> {
    const files = await Dir.globAsync(
      `${File.join(this.destinationRoot, this.migrationPath())}/[0-9]*_*${this.ext()}`,
    );
    const pattern = new RegExp(`\\d+_add_devise_to_${tableName}${this.ext()}$`);
    return files.find((f) => pattern.test(f)) ?? null;
  },

  /** @internal */
  migrationPath(this: OrmHelpersHost): string {
    return this.dbMigratePath();
  },

  /** @internal */
  modelPath(this: OrmHelpersHost): string {
    return (this._modelPath ??= File.join(
      "app",
      "models",
      ...this.classPath(),
      `${dasherize(this.fileName)}${this.ext()}`,
    ));
  },
};

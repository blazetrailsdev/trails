import { constantize, dasherize, humanize, singularize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { NameError } from "@blazetrails/ruby-compat/name-error";

interface OrmHelpersHost {
  columnName: string;
  destinationRoot: string;
  _modelPath?: string;
  ext(): string;
  filePath(): string;
  modelPath(): string;
  tableName(): string;
}

interface ModelClass {
  loadSchema(): Promise<unknown>;
  columnNames(): readonly string[];
}

export const OrmHelpers = {
  modelContents(this: OrmHelpersHost): string {
    if (this.columnName === "aasm_state") {
      return `  static {
    include(this, AASM);

    this.aasm((aasm) => {
    });
  }
`;
    } else {
      return `  static {
    include(this, AASM);

    this.aasm({ column: "${this.columnName}" }, (aasm) => {
    });
  }
`;
    }
  },

  /** @internal */
  async isColumnExists(this: OrmHelpersHost): Promise<boolean> {
    try {
      const klass = constantize(humanize(singularize(this.tableName()))) as ModelClass;
      await klass.loadSchema();
      return klass.columnNames().includes(this.columnName);
    } catch (e) {
      if (!(e instanceof NameError)) throw e;
      return false;
    }
  },

  /** @internal */
  async isModelExists(this: OrmHelpersHost): Promise<boolean> {
    return File.isExistAsync(File.join(this.destinationRoot, this.modelPath()));
  },

  /** @internal */
  modelPath(this: OrmHelpersHost): string {
    return (this._modelPath ??= File.join(
      "app",
      "models",
      `${dasherize(this.filePath())}${this.ext()}`,
    ));
  },
};

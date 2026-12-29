/* eslint-disable @typescript-eslint/no-empty-object-type */
import { include, type Included } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { Base } from "@blazetrails/trailties/generators/active-record";
import { OrmHelpers } from "../aasm/orm-helpers.js";

type ThorInsertHost = {
  injectIntoClass(path: string, klass: unknown, ...args: unknown[]): unknown;
};

const __dir__ = import.meta.dirname;

export interface AASMGenerator extends Included<typeof OrmHelpers> {}

export class AASMGenerator extends Base {
  /** @noRailsEquivalent PERMANENT */
  declare columnName: string;

  static {
    Object.defineProperty(this, "name", { value: "ActiveRecord::Generators::AASMGenerator" });
    include(this, OrmHelpers);
    this.namespace("active-record:aasm");
    this.argument("columnName", { type: "string", default: "aasm_state" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("copyAasmMigration");
    this.methodAdded("generateModel");
    this.methodAdded("injectAasmContent");
  }

  async copyAasmMigration(): Promise<void> {
    if (await this.isColumnExists()) {
      STDOUT.puts("Both model and column exists");
    } else if (await this.isModelExists()) {
      await this.migrationTemplate(
        "migration_existing.ts",
        `db/migrate/add_${this.columnName}_to_${this.tableName()}${this.ext()}`,
      );
    } else {
      await this.migrationTemplate(
        "migration.ts",
        `db/migrate/aasm_create_${this.tableName()}${this.ext()}`,
      );
    }
  }

  async generateModel(): Promise<void> {
    if (!(await this.isModelExists())) {
      await this.invoke("active-record:model", [this.name], { migration: false });
    }
  }

  /** @inventedArm prependFile — PERMANENT */
  async injectAasmContent(): Promise<void> {
    const content = this.modelContents();

    const classPath = this.isNamespaced() ? this.className().split("::") : [this.className()];
    if (await this.isModelExists()) {
      await this.prependFile(
        this.modelPath(),
        'import { AASM } from "@blazetrails/aasm";\n' +
          'import { include } from "@blazetrails/activesupport";\n',
      );
      await (this as unknown as ThorInsertHost).injectIntoClass(
        this.modelPath(),
        classPath.at(-1)!.split("::").at(-1),
        content,
      );
    }
  }
}

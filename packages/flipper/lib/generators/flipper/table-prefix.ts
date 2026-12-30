import "../../constants.flipper-table-prefix.generated.js";
import { Error as ThorError } from "@blazetrails/thor/error";
import { included } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { Base } from "@blazetrails/trailties/generators";

interface TablePrefixHost {
  options: { tablePrefix?: string };
  tablePrefix(): string;
}

const FORMAT = /^[a-z0-9_]*$/;

export const TablePrefix = {
  FORMAT,

  [included](generator: object): void {
    (generator as typeof Base).classOption("tablePrefix", {
      type: "string",
      default: "",
      desc: "Prefix for the flipper_features and flipper_gates tables, such as cross_app_ (lowercase letters, numbers and underscores)",
    });
  },

  /** @internal */
  featureTableName(this: TablePrefixHost): string {
    return `${this.tablePrefix()}flipper_features`;
  },

  /** @internal */
  gateTableName(this: TablePrefixHost): string {
    return `${this.tablePrefix()}flipper_gates`;
  },

  /** @internal */
  prefixedMigrationFileName(this: TablePrefixHost, fileName: string): string {
    return fileName.replace("flipper", `${this.tablePrefix()}flipper`);
  },

  /** @internal */
  featureIndexName(this: TablePrefixHost): string | null {
    return this.tablePrefix() !== "" ? `index_${this.tablePrefix()}flipper_features_on_key` : null;
  },

  /** @internal */
  gateIndexName(this: TablePrefixHost): string | null {
    return this.tablePrefix() !== "" ? `index_${this.tablePrefix()}flipper_gates_on_keys` : null;
  },

  /** @internal */
  tablePrefix(this: TablePrefixHost): string {
    const prefix = rbObjAsString(this.options.tablePrefix);
    if (!FORMAT.test(prefix)) {
      throw new ThorError(
        `--table-prefix must contain only lowercase letters, numbers and underscores (got ${rbInspect(prefix)})`,
      );
    }
    return prefix;
  },
};

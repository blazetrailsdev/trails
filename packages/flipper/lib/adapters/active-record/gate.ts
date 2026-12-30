import "../../constants.active-record-gate.generated.js";
import { Model } from "./model.js";

export class Gate extends Model {
  /** @noRailsEquivalent PERMANENT */
  declare feature_key: string;
  /** @noRailsEquivalent PERMANENT */
  declare key: string;
  /** @noRailsEquivalent PERMANENT */
  declare value: string | null;

  static {
    this.tableName = [Model.tableNamePrefix, "flipper_gates", Model.tableNameSuffix].join("");

    this.validates("feature_key", { presence: true });
    this.validates("key", { presence: true });
  }
}

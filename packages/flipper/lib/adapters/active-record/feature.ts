import "../../constants.active-record-feature.generated.js";
import { Model } from "./model.js";

export class Feature extends Model {
  /** @noRailsEquivalent PERMANENT */
  declare key: string;

  static {
    this.tableName = [Model.tableNamePrefix, "flipper_features", Model.tableNameSuffix].join("");

    this.hasMany("gates", { foreignKey: "feature_key", primaryKey: "key" });

    this.validates("key", { presence: true });
  }
}

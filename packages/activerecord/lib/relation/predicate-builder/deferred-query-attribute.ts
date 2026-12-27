import type { ValueType } from "@blazetrails/activemodel";
import { deepDup } from "@blazetrails/activesupport";
import { Substitute } from "../../statement-cache.js";
import type { TableMetadata } from "../../table-metadata.js";
import { QueryAttribute } from "../query-attribute.js";

/** @noRailsEquivalent PERMANENT */
export class DeferredQueryAttribute extends QueryAttribute {
  constructor(columnName: string, value: unknown, table: TableMetadata) {
    super(columnName, value, table.type(columnName));
    if (
      this.type!.isSerialized() &&
      !(value instanceof Substitute) &&
      !Object.isFrozen(this._valueBeforeTypeCast)
    ) {
      this._valueBeforeTypeCast = deepDup(value);
    }
    Object.defineProperty(this, "type", {
      get: (): ValueType => table.type(columnName),
      enumerable: true,
      configurable: true,
    });
  }

  override get valueForDatabase(): unknown {
    return this._valueForDatabase();
  }

  override isUnboundable(): 1 | -1 | null | undefined {
    Reflect.deleteProperty(this, "_unboundable");
    return super.isUnboundable();
  }
}

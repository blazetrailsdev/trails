import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

type Conditions = Record<string, unknown>;

export class ParameterFilter {
  /** @internal */
  private _caseInsensitiveKeys: string[];
  /** @internal */
  private _stripWhitespaceKeys: string[];

  constructor(caseInsensitiveKeys: string[] | null, stripWhitespaceKeys: string[] | null) {
    this._caseInsensitiveKeys = caseInsensitiveKeys ?? [];
    this._stripWhitespaceKeys = stripWhitespaceKeys ?? [];
  }

  filter(conditions: Conditions): Conditions {
    conditions = this.stringifyParams({ ...conditions });

    Object.assign(
      conditions,
      this.filteredHashByMethodForGivenKeys(
        { ...conditions },
        "downcase",
        this._caseInsensitiveKeys,
      ),
    );
    Object.assign(
      conditions,
      this.filteredHashByMethodForGivenKeys({ ...conditions }, "strip", this._stripWhitespaceKeys),
    );

    return conditions;
  }

  filteredHashByMethodForGivenKeys(
    conditions: Conditions,
    method: "downcase" | "strip",
    conditionKeys: string[],
  ): Conditions {
    for (const k of conditionKeys) {
      if (!Object.hasOwn(conditions, k)) continue;

      const value = conditions[k];
      if (typeof value === "string") {
        conditions[k] = method === "downcase" ? value.toLowerCase() : value.trim();
      }
    }

    return conditions;
  }

  stringifyParams<T>(conditions: T): T {
    if (typeof conditions !== "object" || conditions === null || Array.isArray(conditions)) {
      return conditions;
    }
    for (const [k, v] of Object.entries(conditions)) {
      if (this.isParamRequiresStringConversion(v)) {
        (conditions as Conditions)[k] = rbObjAsString(v);
      }
    }
    return conditions;
  }

  /** @internal */
  protected isParamRequiresStringConversion(_value: unknown): boolean {
    return true;
  }
}

Devise.ParameterFilter = ParameterFilter;

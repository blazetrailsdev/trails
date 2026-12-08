import { Hash, eachPair, hasKey, hashAref, hashAset, update } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { Devise } from "./namespaces.js";

type Conditions = Record<string, unknown> | Hash<string, unknown>;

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
    conditions = this.stringifyParams(rbObjDup(conditions));

    update(
      conditions as Record<string, unknown>,
      this.filteredHashByMethodForGivenKeys(
        rbObjDup(conditions),
        "downcase",
        this._caseInsensitiveKeys,
      ),
    );
    update(
      conditions as Record<string, unknown>,
      this.filteredHashByMethodForGivenKeys(
        rbObjDup(conditions),
        "strip",
        this._stripWhitespaceKeys,
      ),
    );

    return conditions;
  }

  filteredHashByMethodForGivenKeys(
    conditions: Conditions,
    method: "downcase" | "strip",
    conditionKeys: string[],
  ): Conditions {
    for (const k of conditionKeys) {
      if (!hasKey(conditions, k)) continue;

      const value = hashAref(conditions, k);
      if (typeof value === "string") {
        hashAset(conditions, k, method === "downcase" ? value.toLowerCase() : strip(value));
      }
    }

    return conditions;
  }

  stringifyParams<T>(conditions: T): T {
    if (
      !(conditions instanceof Hash) &&
      (typeof conditions !== "object" ||
        conditions === null ||
        Object.getPrototypeOf(conditions) !== Object.prototype)
    ) {
      return conditions;
    }
    eachPair(conditions as Conditions, (k: string, v: unknown) => {
      if (this.isParamRequiresStringConversion(v)) hashAset(conditions, k, rbObjAsString(v));
    });
    return conditions;
  }

  /** @internal */
  protected isParamRequiresStringConversion(_value: unknown): boolean {
    return true;
  }
}

Devise.ParameterFilter = ParameterFilter;

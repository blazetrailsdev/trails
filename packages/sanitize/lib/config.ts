import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { classModule, rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { Method } from "@blazetrails/ruby-compat/method";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";

export class Config {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  static freezeConfig<T>(config: T): T {
    if (isPlainHash(config)) {
      Object.entries(config).forEach(([key, c]) => {
        const frozen = Config.freezeConfig(c);
        if (frozen !== c) hashAset(config, key, frozen);
      });
    } else if (Array.isArray(config)) {
      config.forEach((c: unknown, i) => {
        const frozen = Config.freezeConfig(c);
        if (frozen !== c) config[i] = frozen;
      });
    } else if (config instanceof globalThis.Set) {
      const set = config instanceof Set ? config : new Set(config);
      set.forEach((c: unknown) => Config.freezeConfig(c));
      return set.freeze() as T;
    }

    return Object.freeze(config);
  }

  static merge(config: object, otherConfig: object = {}): Record<string, unknown> {
    if (!isPlainHash(config)) throw new ArgumentError("config must be a Hash");
    if (!isPlainHash(otherConfig)) throw new ArgumentError("other_config must be a Hash");

    const merged: Record<string, unknown> = {};
    const keys = new Set(Object.keys(config).concat(Object.keys(otherConfig)));

    keys.forEach((key) => {
      const oldval = hashAref(config, key);

      if (Object.hasOwn(otherConfig, key)) {
        const newval = otherConfig[key];

        hashAset(
          merged,
          key,
          isPlainHash(oldval) && isPlainHash(newval)
            ? Object.keys(oldval).length === 0
              ? rbObjDup(newval)
              : Config.merge(oldval, newval)
            : Array.isArray(newval) && key !== "transformers"
              ? new Set(newval)
              : Config.canDupe(newval)
                ? rbObjDup(newval)
                : newval,
        );
      } else {
        hashAset(merged, key, Config.canDupe(oldval) ? rbObjDup(oldval) : oldval);
      }
    });

    return merged;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE extractor-does-not-model-private-class-method
   */
  static canDupe(value: unknown): boolean {
    return !(
      value === true ||
      value === false ||
      value == null ||
      typeof value === "function" ||
      value instanceof Method ||
      rbObjIsKindOf(value, rbCNumeric) ||
      isSymbol(value)
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Config, null, "Sanitize::Config"]]);

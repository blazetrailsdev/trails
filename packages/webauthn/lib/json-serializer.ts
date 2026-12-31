import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface JSONSerializerHost {
  /** @internal */
  attributes(): string[];
  /** @internal */
  toHash(): Record<string, unknown>;
  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  deepCamelizeKeys(object: unknown): unknown;
  /** @internal */
  camelize(term: unknown): string;
}

export const JSONSerializer = {
  asJson(this: object, ..._args: unknown[]): Record<string, unknown> {
    const self = this as JSONSerializerHost;
    return self.deepCamelizeKeys(self.toHash()) as Record<string, unknown>;
  },

  /** @internal */
  toHash(this: object): Record<string, unknown> {
    const self = this as JSONSerializerHost & Record<string, unknown>;
    const hash: Record<string, unknown> = {};
    for (const attributeName of self.attributes()) {
      let value = self[attributeName];
      if (typeof value === "function") value = value.call(self);

      if (rbObjRespondTo(value, "asJson")) {
        value = (value as { asJson?(): unknown }).asJson?.() ?? value;
      }

      if (value != null && value !== false) {
        hash[attributeName] = value;
      }
    }
    return hash;
  },

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  deepCamelizeKeys(this: object, object: unknown): unknown {
    const self = this as JSONSerializerHost;
    if (object instanceof Map || rbObjIsKindOf(object, Hash)) {
      const result: Record<string, unknown> = {};
      for (const [key, value] of object instanceof Map
        ? (object as Map<unknown, unknown>)
        : Object.entries(object as object)) {
        result[self.camelize(key)] = self.deepCamelizeKeys(value);
      }
      return result;
    } else if (Array.isArray(object)) {
      return object.map((element) => self.deepCamelizeKeys(element));
    } else {
      return object;
    }
  },

  /** @internal */
  camelize(this: object, term: unknown): string {
    const [firstTerm, ...rest] = rbObjAsString(term).split("_");

    return [
      firstTerm,
      ...rest.map((word) => word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase()),
    ].join("");
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => JSONSerializer, null, "WebAuthn::JSONSerializer"]]);

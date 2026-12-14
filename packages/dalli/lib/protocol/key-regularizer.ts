import { classModule } from "@blazetrails/ruby-compat/include";
import { Dalli } from "../dalli.js";

export class KeyRegularizer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static isRequired(key: string): boolean {
    for (let i = 0; i < key.length; i++) {
      const code = key.charCodeAt(i);
      if (code <= 0x20 || code >= 0x7f) return true;
    }
    return false;
  }
}

Dalli.Protocol.Meta.KeyRegularizer = KeyRegularizer;

import { classModule } from "@blazetrails/ruby-compat/include";
import { pack, unpack1 } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { Dalli, DalliError } from "../dalli.js";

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

  static encode(key: string): string {
    return pack([new TextEncoder().encode(key)], "m0");
  }

  static decode(encodedKey: string): string | Uint8Array {
    try {
      const strictBase64Decoded = unpack1(encodedKey, "m0")!;
      return forceEncoding(strictBase64Decoded, "UTF-8");
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      throw new DalliError(
        `Reply key ${rbInspect(encodedKey)} is marked base64 but isn't valid base64`,
      );
    }
  }
}

Dalli.Protocol.Meta.KeyRegularizer = KeyRegularizer;

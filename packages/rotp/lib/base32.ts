import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";

export class Base32Error extends RuntimeError {}

export class Base32 {
  static readonly Base32Error: typeof Base32Error = Base32Error;
  static readonly CHARS: readonly string[] = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"];
  static readonly SHIFT = 5;
  static readonly MASK = 31;

  static decode(str: string): Uint8Array {
    let buffer = 0;
    let idx = 0;
    let bitsLeft = 0;
    str = str.replaceAll("=", "").toUpperCase();
    const result: number[] = [];
    for (const char of str) {
      buffer = buffer << Base32.SHIFT;
      buffer = buffer | (Base32.decodeQuint(char) & Base32.MASK);
      bitsLeft = bitsLeft + Base32.SHIFT;
      if (bitsLeft >= 8) {
        result[idx] = (buffer >> (bitsLeft - 8)) & 255;
        idx = idx + 1;
        bitsLeft = bitsLeft - 8;
      }
    }
    return Uint8Array.from(result);
  }

  /** @inventedArm if — PERMANENT */
  static encode(b: Uint8Array): string {
    const data = b;
    if (data.length === 0) throw new NoMethodError("undefined method '>>' for nil");
    let out = "";
    let buffer = data[0];
    let idx = 1;
    let bitsLeft = 8;
    while (bitsLeft > 0 || idx < data.length) {
      if (bitsLeft < Base32.SHIFT) {
        if (idx < data.length) {
          buffer = buffer << 8;
          buffer = buffer | (data[idx] & 255);
          bitsLeft = bitsLeft + 8;
          idx = idx + 1;
        } else {
          const pad = Base32.SHIFT - bitsLeft;
          buffer = buffer << pad;
          bitsLeft = bitsLeft + pad;
        }
      }
      const val = Base32.MASK & (buffer >> (bitsLeft - Base32.SHIFT));
      bitsLeft = bitsLeft - Base32.SHIFT;
      out += Base32.CHARS[val];
    }
    return out;
  }

  static random(byteLength = 20): string {
    const randBytes = SecureRandom.randomBytes(byteLength);
    return this.encode(randBytes);
  }

  static randomBase32(strLen = 32): string {
    const byteLength = Math.floor((strLen * 5) / 8);
    return this.random(byteLength);
  }

  /** @internal */
  private static decodeQuint(q: string): number {
    const index = Base32.CHARS.indexOf(q);
    if (index === -1) throw new Base32Error(`Invalid Base32 Character - '${q}'`);
    return index;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Base32, null, "ROTP::Base32"],
  [() => Base32Error, null, "ROTP::Base32::Base32Error"],
]);

import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { Base32 } from "./base32.js";
import type { URI } from "./otp/uri.js";

export interface OTPOptions {
  digits?: number | null;
  digest?: string | null;
  name?: string | null;
  issuer?: string | null;
  provisioningParams?: Record<string, unknown> | null;
  skipDefaultUriParams?: boolean | null;
}

const DEFAULT_DIGITS = 6;
const DEFAULT_DIGEST = "sha1";

export class OTP {
  static readonly DEFAULT_DIGITS = DEFAULT_DIGITS;
  static readonly DEFAULT_DIGEST = DEFAULT_DIGEST;
  declare static readonly URI: typeof URI;

  readonly secret: string;
  readonly digits: number;
  readonly digest: string;
  readonly name: string | null;
  readonly issuer: string | null;
  readonly provisioningParams: Record<string, unknown>;
  readonly skipDefaultUriParams: boolean | null;

  constructor(s: string, options: OTPOptions = {}) {
    this.digits = options.digits ?? DEFAULT_DIGITS;
    this.digest = options.digest ?? DEFAULT_DIGEST;
    this.name = options.name ?? null;
    this.issuer = options.issuer ?? null;
    this.provisioningParams = options.provisioningParams ?? {};
    this.skipDefaultUriParams = Object.hasOwn(options, "skipDefaultUriParams")
      ? (options.skipDefaultUriParams ?? null)
      : true;
    this.secret = s;
  }

  generateOtp(input: number | bigint): string {
    const hmac = OpenSSL.HMAC.digest(
      OpenSSL.Digest.new(this.digest),
      this.byteSecret(),
      this.intToBytestring(input),
    );

    const offset = hmac.at(-1)! & 0xf;
    const code =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const codeStr = String(
      10n ** BigInt(this.digits) + (BigInt(code) % 10n ** BigInt(this.digits)),
    );
    return codeStr.slice(-this.digits);
  }

  /** @internal */
  protected verify(input: string, generated: string): boolean {
    if (typeof input !== "string") throw new ArgumentError("`otp` should be a String");

    return this.timeConstantCompare(input, generated);
  }

  /** @internal */
  private byteSecret(): Uint8Array {
    return Base32.decode(this.secret);
  }

  /**
   * @inventedArm if — PERMANENT
   * @internal
   */
  private intToBytestring(int: number | bigint, padding = 8): Uint8Array {
    if (!(int >= 0)) {
      throw new ArgumentError("#int_to_bytestring requires a positive number");
    }

    if (typeof int === "number" && !Number.isInteger(int)) {
      throw new NoMethodError("undefined method '&' for an instance of Float");
    }

    int = BigInt(int);
    const result: number[] = [];
    while (int !== 0n) {
      result.push(Number(int & 0xffn));
      int >>= 8n;
    }
    while (result.length < padding) result.push(0);
    return Uint8Array.from(result.reverse());
  }

  /** @internal */
  private timeConstantCompare(a: string, b: string): boolean {
    if (a === "" || b === "" || rbStrBytesize(a) !== rbStrBytesize(b)) return false;

    const l = [...new TextEncoder().encode(a)];
    let res = 0;
    for (const byte of new TextEncoder().encode(b)) res |= byte ^ l.shift()!;
    return res === 0;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OTP, null, "ROTP::OTP"]]);

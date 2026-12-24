import { urlEncode } from "@blazetrails/activesupport/core-ext/tse/util";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rstrip, strip } from "@blazetrails/ruby-compat/string/method-table";
import { HOTP } from "../hotp.js";
import { OTP } from "../otp.js";
import { DEFAULT_INTERVAL, TOTP } from "../totp.js";

export class URI {
  /** @internal */
  private readonly _otp: TOTP | HOTP;
  /** @internal */
  private readonly _accountName: string;
  /** @internal */
  private readonly _counter: number | bigint | null;

  constructor(
    otp: TOTP | HOTP,
    {
      accountName = null,
      counter = null,
    }: { accountName?: string | null; counter?: number | bigint | null } = {},
  ) {
    this._otp = otp;
    this._accountName = accountName ?? "";
    this._counter = counter;
  }

  toString(): string {
    return `otpauth://${this.type() ?? ""}/${this.label()}?${this.parameters()}`;
  }

  /** @internal */
  private algorithm(): string | null {
    if (this.skipDefaultUriParams() && this._otp.digest === OTP.DEFAULT_DIGEST) return null;

    return this._otp.digest.toUpperCase();
  }

  /** @internal */
  private counter(): number | bigint | null {
    if (this._otp instanceof TOTP) return null;
    if (this._counter == null) throw new RuntimeError("");

    return this._counter;
  }

  /** @internal */
  private digits(): number | null {
    if (this.skipDefaultUriParams() && this._otp.digits === OTP.DEFAULT_DIGITS) return null;

    return this._otp.digits;
  }

  /** @internal */
  private issuer(): string | null {
    return this._otp.issuer != null ? strip(this._otp.issuer).replaceAll(":", "_") : null;
  }

  /** @internal */
  private label(): string {
    return [this.issuer(), rstrip(this._accountName)]
      .filter((s) => s != null)
      .map((s) => s.replaceAll(":", "_"))
      .map((s) => urlEncode(s))
      .join(":");
  }

  /** @internal */
  private parameters(): string {
    return Object.entries({
      secret: this._otp.secret,
      issuer: this.issuer(),
      algorithm: this.algorithm(),
      digits: this.digits(),
      period: this.period(),
      counter: this.counter(),
      ...this._otp.provisioningParams,
    })
      .filter(([, v]) => v != null)
      .map(([k, v]) => `${k}=${urlEncode(v)}`)
      .join("&");
  }

  /** @internal */
  private period(): number | null {
    if (this._otp instanceof HOTP) return null;
    if (this.skipDefaultUriParams() && this._otp.interval === DEFAULT_INTERVAL) {
      return null;
    }

    return this._otp.interval;
  }

  /** @internal */
  private type(): string | null {
    if (this._otp instanceof TOTP) return "totp";
    else if (this._otp instanceof HOTP) return "hotp";
    return null;
  }

  /** @internal */
  private skipDefaultUriParams(): boolean | null {
    return this._otp.skipDefaultUriParams;
  }
}

Object.defineProperty(OTP, "URI", { value: URI, enumerable: true });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => URI, null, "ROTP::OTP::URI"]]);

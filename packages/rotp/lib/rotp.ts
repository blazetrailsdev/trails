import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base32, Base32Error } from "./base32.js";
import { OTP } from "./otp.js";
import { URI } from "./otp/uri.js";
import { HOTP } from "./hotp.js";
import { DEFAULT_INTERVAL, TOTP } from "./totp.js";

export type { OTPOptions } from "./otp.js";
export type { TimeLike, TOTPOptions } from "./totp.js";
export { Base32, Base32Error, DEFAULT_INTERVAL, HOTP, OTP, TOTP, URI };

/** @noRailsEquivalent PERMANENT */
export class ROTP {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly DEFAULT_INTERVAL = DEFAULT_INTERVAL;
  static readonly Base32: typeof Base32 = Base32;
  static readonly OTP: typeof OTP = OTP;
  static readonly HOTP: typeof HOTP = HOTP;
  static readonly TOTP: typeof TOTP = TOTP;
}

constSet(TopLevel, "ROTP", ROTP);

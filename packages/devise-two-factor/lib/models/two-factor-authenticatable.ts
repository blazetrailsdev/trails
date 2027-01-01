import { Concern, extend, isPresent } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { DatabaseAuthenticatable } from "@blazetrails/devise/models/database-authenticatable.js";
import { ROTP, type TOTP, type TOTPOptions } from "@blazetrails/rotp";
import {
  classModule,
  include,
  rbCallSuper,
  rbModInstanceMethod,
} from "@blazetrails/ruby-compat/include";
import { fixDiv } from "@blazetrails/ruby-compat/numeric";
import {
  rbModAttrReader,
  rbModAttrWriter,
  rbModMethodDefined,
} from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";

interface OtpOptions extends TOTPOptions {
  otpSecret?: string | null;
}

type TwoFactorAuthenticatableRecord = TwoFactorAuthenticatable & {
  get(attrName: string): unknown;
  saveBang(options: { validate: boolean }): Promise<unknown>;
};

interface TwoFactorAuthenticatableClass {
  prototype: object;
  otpSecretLength: number;
  otpAllowedDrift: number;
  otpSecretEncryptionKey: string | null;
  otpEncryptedAttributeOptions: Record<string, unknown> | null;
  splattableEncryptedAttrOptions(): Record<string, unknown>;
  encrypts(...args: unknown[]): void;
}

export const ClassMethods = {
  generateOtpSecret(
    this: TwoFactorAuthenticatableClass,
    otpSecretLength: number = this.otpSecretLength,
  ): string {
    return ROTP.Base32.random(otpSecretLength);
  },

  splattableEncryptedAttrOptions(this: TwoFactorAuthenticatableClass): Record<string, unknown> {
    if (this.otpEncryptedAttributeOptions == null) return {};

    return this.otpEncryptedAttributeOptions;
  },
};
Devise.Models!.config(
  ClassMethods,
  "otpSecretLength",
  "otpAllowedDrift",
  "otpEncryptedAttributeOptions",
  "otpSecretEncryptionKey",
);

export class TwoFactorAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  declare otpAttempt: string | null;
  /** @noRailsEquivalent PERMANENT */
  declare consumed_timestep: number | null;

  get otp_secret(): string | null {
    const otpSecret = (this as unknown as TwoFactorAuthenticatableRecord).get("otp_secret") as
      string | null;
    if (otpSecret != null) return otpSecret;

    return this.legacyOtpSecret();
  }

  legacyOtpSecret(): string | null {
    return null;
  }

  static requiredFields(_klass: unknown): string[] {
    return ["otp_secret", "consumed_timestep"];
  }

  async validateAndConsumeOtpBang(
    this: TwoFactorAuthenticatableRecord,
    code: string | null,
    options: { otpSecret?: string | null } = {},
  ): Promise<boolean> {
    const otpSecret = options.otpSecret ?? this.otp_secret;
    if (!(isPresent(code) && isPresent(otpSecret))) return false;

    const totp = this.otp(otpSecret);

    let afterTimestamp: number | null = null;
    if (this.consumed_timestep != null) {
      afterTimestamp = this.consumed_timestep * totp.interval;
    }

    const { otpAllowedDrift } = this.constructor as unknown as TwoFactorAuthenticatableClass;
    const timestamp = totp.verify(code!.replace(/[ \t\r\n\f\v]+/g, ""), {
      driftBehind: otpAllowedDrift,
      driftAhead: otpAllowedDrift,
      after: afterTimestamp,
    });
    if (timestamp != null) return await this.consumeOtpBang(totp, timestamp);

    return false;
  }

  otp(otpSecret: string | null = this.otp_secret): TOTP {
    return new ROTP.TOTP(otpSecret!);
  }

  currentOtp(): string {
    return this.otp().at(Time.now());
  }

  otpProvisioningUri(account: string, options: OtpOptions = {}): string {
    const otpSecret = options.otpSecret ?? this.otp_secret;
    return new ROTP.TOTP(otpSecret!, options).provisioningUri(account);
  }

  cleanUpPasswords(): void {
    rbCallSuper(this, TwoFactorAuthenticatable.prototype.cleanUpPasswords);
    this.otpAttempt = null;
  }

  /** @internal */
  async consumeOtpBang(
    this: TwoFactorAuthenticatableRecord,
    otp: TOTP,
    timestamp: number,
  ): Promise<boolean> {
    const timestep = fixDiv(timestamp, otp.interval);

    if (this.consumed_timestep !== timestep) {
      this.consumed_timestep = timestep;
      await this.saveBang({ validate: false });

      return true;
    }

    return false;
  }
}

extend(TwoFactorAuthenticatable, Concern);
include(TwoFactorAuthenticatable, DatabaseAuthenticatable);
Object.defineProperty(TwoFactorAuthenticatable, "ClassMethods", { value: ClassMethods });
Concern.included.call(
  TwoFactorAuthenticatable,
  null,
  function (this: TwoFactorAuthenticatableClass) {
    this.encrypts("otp_secret", { ...this.splattableEncryptedAttrOptions() });
    const isOwn = (name: string): boolean =>
      rbModMethodDefined(this, name, false) && rbModInstanceMethod(this, name).owner === this;
    if (!isOwn("otpAttempt")) rbModAttrReader(this, "otpAttempt");
    if (!isOwn("otpAttempt=")) rbModAttrWriter(this, "otpAttempt");
  },
);

Devise.Models!.TwoFactorAuthenticatable = TwoFactorAuthenticatable;

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface TwoFactorAuthenticatable extends DatabaseAuthenticatable {
        get otpAttempt(): string | null;
        set otpAttempt(value: string | null);
        get otp_secret(): string | null;
        set otp_secret(value: string | null);
        legacyOtpSecret(): string | null;
        validateAndConsumeOtpBang(
          code: string | null,
          options?: { otpSecret?: string | null },
        ): Promise<boolean>;
        otp(otpSecret?: string | null): TOTP;
        currentOtp(): string;
        otpProvisioningUri(account: string, options?: OtpOptions): string;
        cleanUpPasswords(): void;
        consumeOtpBang(otp: TOTP, timestamp: number): Promise<boolean>;
      }

      namespace TwoFactorAuthenticatable {
        interface ClassMethods extends Pick<
          TwoFactorAuthenticatableClass,
          | "otpSecretLength"
          | "otpAllowedDrift"
          | "otpEncryptedAttributeOptions"
          | "otpSecretEncryptionKey"
          | "splattableEncryptedAttrOptions"
        > {
          generateOtpSecret(otpSecretLength?: number): string;
        }
      }
    }
  }
}

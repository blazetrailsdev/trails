import { Concern, extend } from "@blazetrails/activesupport";
import { aryDelete } from "@blazetrails/ruby-compat/array";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Devise } from "../namespaces.js";

type TwoFactorBackupableRecord = TwoFactorBackupable & {
  constructor: TwoFactorBackupableClass;
  saveBang(options: { validate: boolean }): Promise<unknown>;
};

interface TwoFactorBackupableClass {
  otpBackupCodeLength: number;
  otpNumberOfBackupCodes: number;
  pepper: string | null;
  stretches: number;
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "otpBackupCodeLength", "otpNumberOfBackupCodes", "pepper");

export class TwoFactorBackupable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  /** @noRailsEquivalent PERMANENT */
  declare otp_backup_codes: unknown;

  static requiredFields(_klass: unknown): string[] {
    return ["otp_backup_codes"];
  }

  /** @missingRailsName class — PERMANENT */
  generateOtpBackupCodesBang(this: TwoFactorBackupableRecord): string[] {
    const klass = this.constructor as unknown as TwoFactorBackupableClass;
    const codes: string[] = [];
    const numberOfCodes = klass.otpNumberOfBackupCodes;
    const codeLength = klass.otpBackupCodeLength;

    for (let i = 0; i < numberOfCodes; i++) {
      codes.push(SecureRandom.hex(codeLength));
    }

    const hashedCodes = codes.map((code) => Devise.Encryptor!.digest(klass, code));
    this.otp_backup_codes = hashedCodes;

    return codes;
  }

  /**
   * @missingRailsName class — PERMANENT
   * @missingRailsRaise TypeError — PERMANENT
   */
  async invalidateOtpBackupCodeBang(
    this: TwoFactorBackupableRecord,
    code: string | null,
  ): Promise<boolean> {
    const codes = this.otp_backup_codes ?? [];

    if (!Array.isArray(codes)) {
      throw new TypeError(
        `\`otp_backup_codes\` is expected to be an Array, got ${rbModName(rbObjClass(codes))}. Hint: If your database does not support arrays, does your model correctly \`serialize("otp_backup_codes", { type: Array, coder: JSON })\`?`,
      );
    }

    for (const backupCode of codes as string[]) {
      if (!Devise.Encryptor!.compare(this.constructor, backupCode, code)) continue;

      aryDelete(codes, backupCode);
      this.otp_backup_codes = codes;
      await this.saveBang({ validate: false });
      return true;
    }

    return false;
  }
}

extend(TwoFactorBackupable, Concern);
Object.defineProperty(TwoFactorBackupable, "ClassMethods", { value: ClassMethods });

Devise.Models!.TwoFactorBackupable = TwoFactorBackupable;

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface TwoFactorBackupable {
        generateOtpBackupCodesBang(): string[];
        invalidateOtpBackupCodeBang(code: string | null): Promise<boolean>;
      }

      namespace TwoFactorBackupable {
        type ClassMethods = Pick<
          TwoFactorBackupableClass,
          "otpBackupCodeLength" | "otpNumberOfBackupCodes" | "pepper"
        >;
      }
    }
  }
}

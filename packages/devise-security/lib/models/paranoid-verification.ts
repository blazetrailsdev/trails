import { Concern, extend, zone, type TimeZone } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import "../devise-security.js";
import "../hooks/paranoid-verification.js";

type ParanoidVerificationRecord = ParanoidVerification & {
  paranoid_verification_code: string | null;
  paranoid_verification_attempt: number;
  updateWithoutPassword(params: Record<string, unknown>): Promise<boolean | undefined>;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    ParanoidVerification?: typeof ParanoidVerification;
  }
}

export class ParanoidVerification {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  isNeedParanoidVerification(this: ParanoidVerificationRecord): boolean {
    return rtest(this.paranoid_verification_code);
  }

  async verifyCode(
    this: ParanoidVerificationRecord,
    code: string | null,
  ): Promise<boolean | undefined> {
    let attempt = this.paranoid_verification_attempt;

    if ((attempt += 1) >= Devise.paranoidCodeRegenerateAfterAttempt) {
      return await this.generateParanoidCode();
    } else if (code === this.paranoid_verification_code) {
      attempt = 0;
      return await this.updateWithoutPassword({
        paranoid_verification_code: null,
        paranoid_verified_at: (zone() as TimeZone).now(),
        paranoid_verification_attempt: attempt,
      });
    } else {
      return await this.updateWithoutPassword({ paranoid_verification_attempt: attempt });
    }
  }

  paranoidAttemptsRemaining(this: ParanoidVerificationRecord): number {
    return Devise.paranoidCodeRegenerateAfterAttempt - this.paranoid_verification_attempt;
  }

  async generateParanoidCode(this: ParanoidVerificationRecord): Promise<boolean | undefined> {
    return await this.updateWithoutPassword({
      paranoid_verification_code: rbProcCall(Devise.verificationCodeGenerator),
      paranoid_verification_attempt: 0,
    });
  }
}

extend(ParanoidVerification, Concern);

Devise.Models!.ParanoidVerification = ParanoidVerification;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface ParanoidVerification {
        isNeedParanoidVerification(): boolean;
        verifyCode(code: string | null): Promise<boolean | undefined>;
        paranoidAttemptsRemaining(): number;
        generateParanoidCode(): Promise<boolean | undefined>;
      }
    }
  }
}

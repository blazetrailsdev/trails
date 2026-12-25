import "@blazetrails/devise";
import { DatabaseAuthenticatable } from "@blazetrails/devise/strategies/database-authenticatable.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

interface Resource {
  otp_required_for_login: unknown;
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  validateAndConsumeOtpBang(code: unknown): Promise<boolean>;
}

interface TwoFactorAuthenticatableModel {
  new (): { password: unknown };
  findForDatabaseAuthentication(conditions: unknown): Promise<Resource | null>;
}

export class TwoFactorAuthenticatable extends DatabaseAuthenticatable {
  override async authenticateBang(): Promise<void> {
    const to = this.mapping().to as unknown as TwoFactorAuthenticatableModel;
    const resource = await to.findForDatabaseAuthentication(this.authenticationHash);

    let hashed = false;
    if (
      await this.validate(resource, () => {
        hashed = true;
        return this.validateOtp(resource!);
      })
    ) {
      await super.authenticateBang();
    } else {
      if (!hashed && Devise.paranoid) new to().password = this.password;
    }

    if (resource == null) this.fail(Devise.paranoid ? ":invalid" : ":not_found_in_database");

    if (this.result === "failure") this._halted = false;
  }

  async validateOtp(resource: Resource): Promise<boolean | null> {
    if (!rtest(resource.otp_required_for_login)) return true;
    const params = this.params()[this.scope!] as { otpAttempt?: unknown } | null | undefined;
    if (params == null || params["otpAttempt"] == null) return null;
    return await resource.validateAndConsumeOtpBang(params["otpAttempt"]);
  }
}

constSet(Devise.Strategies, "TwoFactorAuthenticatable", TwoFactorAuthenticatable);

Strategies.add("twoFactorAuthenticatable", TwoFactorAuthenticatable);

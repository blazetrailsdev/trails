import "@blazetrails/devise";
import { DatabaseAuthenticatable } from "@blazetrails/devise/strategies/database-authenticatable.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

interface Resource {
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  invalidateOtpBackupCodeBang(code: unknown): Promise<boolean>;
}

interface TwoFactorBackupableModel {
  findForDatabaseAuthentication(conditions: unknown): Promise<Resource | null>;
}

export class TwoFactorBackupable extends DatabaseAuthenticatable {
  override async authenticateBang(): Promise<void> {
    const resource = await (
      this.mapping().to as unknown as TwoFactorBackupableModel
    ).findForDatabaseAuthentication(this.authenticationHash);

    if (await this.validate(resource, () => this.validateBackupCode(resource!))) {
      await super.authenticateBang();
    }

    if (resource == null) this.fail(Devise.paranoid ? ":invalid" : ":not_found_in_database");

    if (this.result === "failure") this._halted = false;
  }

  async validateBackupCode(resource: Resource): Promise<boolean | null> {
    const params = this.params()[this.scope!] as { otpAttempt?: unknown } | null | undefined;
    if (params == null || params["otpAttempt"] == null) return null;
    return await resource.invalidateOtpBackupCodeBang(params["otpAttempt"]);
  }
}

constSet(Devise.Strategies, "TwoFactorBackupable", TwoFactorBackupable);

Strategies.add("twoFactorBackupable", TwoFactorBackupable);

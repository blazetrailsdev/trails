import { beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Encryption } from "@blazetrails/activerecord/encryption";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import { boot } from "./boot.js";

await boot(async () => {
  await import("../internal/config/environment.js");
  Devise.setup((config) => {
    config.warden((manager) => {
      manager.defaultStrategies({ scope: "otp_account" }).unshift("twoFactorAuthenticatable");
      manager.defaultStrategies({ scope: "otp_account" }).unshift("twoFactorBackupable");
    });
  });
  Trails.application!.routes().append(function () {
    this.deviseFor("otp_accounts");
  });
  Encryption.configure({
    primaryKey: "x7VbnQk2Lw9RfTz4HsYc8MdJp3GaUe6N",
    deterministicKey: "Jq5WmXr8Ct2KvZy7BhNs4PfDg9LaEu3T",
    keyDerivationSalt: "Rf6YkTn3Hd8QwVx5GjMz2BsCp7LeAu9S",
  });
  await import("@blazetrails/devise-two-factor");

  const { ApplicationRecord } = await import("../internal/app/models/application-record.js");
  class OtpAccount extends ApplicationRecord {
    static {
      this.tableName = "accounts";
      this.devise(
        "twoFactorAuthenticatable",
        "twoFactorBackupable",
        "passkeyAuthenticatable",
        "webauthnTwoFactorAuthenticatable",
      );
      this.hasMany("webauthnCredentials", { foreignKey: "account_id", dependent: "destroy" });
      this.serialize("otp_backup_codes", { type: Array, coder: JSON });
    }
  }
  constSet(TopLevel, "OtpAccount", OtpAccount);
});

Devise._wardenConfigured = false;
Devise.configureWardenBang();

const connection = await Base.leaseConnection();
await connection.addColumn("accounts", "otp_secret", "string");
await connection.addColumn("accounts", "consumed_timestep", "integer");
await connection.addColumn("accounts", "otp_required_for_login", "boolean");
await connection.addColumn("accounts", "otp_backup_codes", "text");

const { origin, PASSWORD, randomChallenge, requestTest } = await import("./request-test.js");

interface OtpAccountRecord
  extends Base, Devise.Models.TwoFactorAuthenticatable, Devise.Models.TwoFactorBackupable {
  otp_backup_codes: string[] | null;
  webauthnCredentials: Devise.Models.WebauthnTwoFactorAuthenticatable["webauthnCredentials"];
}

const OtpAccount = (): typeof Base & Devise.Models.TwoFactorAuthenticatable.ClassMethods =>
  constGet(TopLevel, "OtpAccount") as never;

export function describeCodesWithASecurityKey(name: string): void {
  describe(name, () => {
    const spec = requestTest();
    let account: OtpAccountRecord;

    beforeEach(async () => {
      account = (await OtpAccount().createBang({
        email: "test@example.com",
        password: PASSWORD,
        otp_secret: OtpAccount().generateOtpSecret(),
      })) as OtpAccountRecord;
    });

    async function addSecurityKey(): Promise<void> {
      const client = new FakeClient(origin());
      const credential = WebAuthn.Credential.fromCreate(
        client.create({ challenge: randomChallenge() }),
      );
      await account.webauthnCredentials.createBang({
        external_id: credential.id,
        name: "Test Security Key",
        public_key: credential.publicKey(),
        sign_count: credential.signCount(),
        authentication_factor: "second_factor",
      });
    }

    async function signIn(otpAttempt?: string): Promise<string> {
      const { t } = spec;
      await t.post("/otp_accounts/sign-in", {
        params: { otp_account: { email: "test@example.com", password: PASSWORD, otpAttempt } },
      });
      return new URL(t.response.location!, origin()).pathname;
    }

    it("signs in with the password when there is no security key", async () => {
      expect(await signIn()).toBe("/");
    });

    it("asks for the security key after the password", async () => {
      await addSecurityKey();
      expect(await signIn()).toBe("/otp_accounts/two_factor_authentication/new");
    });

    it("asks for the security key after the password and a code", async () => {
      await addSecurityKey();
      await account.updateBang({ otp_required_for_login: true });
      expect(await signIn(account.currentOtp())).toBe(
        "/otp_accounts/two_factor_authentication/new",
      );
    });

    it("asks for the security key after the password and a backup code", async () => {
      await addSecurityKey();
      const [code] = await account.generateOtpBackupCodesBang();
      await account.updateBang({ otp_required_for_login: true });
      expect(await signIn(code)).toBe("/otp_accounts/two_factor_authentication/new");
    });
  });
}

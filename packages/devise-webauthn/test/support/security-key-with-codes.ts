import { Schema } from "@blazetrails/activerecord";
import { Trails } from "@blazetrails/trailties";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import { beforeEach, describe, expect, it } from "vitest";
import type { Account as BaseAccount } from "../internal/app/models/account.js";
import { boot } from "./boot.js";

type Account = BaseAccount &
  Devise.Models.TwoFactorAuthenticatable &
  Devise.Models.TwoFactorBackupable & { otp_required_for_login: boolean };

await boot(async () => {
  await import("../internal/config/application.js");
  const { encryption } = Trails.application!.config.activeRecord;
  encryption.primaryKey = "x7VbnQk2Lw9RfTz4HsYc8MdJp3GaUe6N";
  encryption.deterministicKey = "Jq5WmXr8Ct2KvZy7BhNs4PfDg9LaEu3T";
  encryption.keyDerivationSalt = "Rf6YkTn3Hd8QwVx5GjMz2BsCp7LeAu9S";
  await import("../internal/config/environment.js");
  const { Account } = await import("../internal/app/models/account.js");
  Account.devise("twoFactorAuthenticatable", "twoFactorBackupable");
  Account.serialize("otp_backup_codes", { type: Array, coder: JSON });
});
await Schema.define({}, async (ctx) => {
  await ctx.addColumn("accounts", "otp_secret", "string");
  await ctx.addColumn("accounts", "otp_backup_codes", "text");
  await ctx.addColumn("accounts", "consumed_timestep", "integer");
  await ctx.addColumn("accounts", "otp_required_for_login", "boolean");
});
const { Account } = await import("../internal/app/models/account.js");
Account.resetColumnInformation();
const { createAccount, origin, PASSWORD, randomChallenge, requestTest } =
  await import("./request-test.js");

export function securityKeyWithCodes(): void {
  describe("a user with one-time codes and a security key", () => {
    const spec = requestTest();
    let user: Account;
    let backupCode: string;

    beforeEach(async () => {
      user = (await createAccount({
        webauthn_id: WebAuthn.generateUserId(),
        otp_secret: (Account as unknown as { generateOtpSecret(): string }).generateOtpSecret(),
        otp_required_for_login: true,
      })) as Account;
      [backupCode] = user.generateOtpBackupCodesBang();
      await user.saveBang();
    });

    async function addSecurityKey(): Promise<void> {
      const credential = WebAuthn.Credential.fromCreate(
        new FakeClient(origin()).create({ challenge: randomChallenge() }),
      );
      await user.secondFactorWebauthnCredentials.createBang({
        external_id: credential.id,
        name: "Key",
        public_key: credential.publicKey(),
        sign_count: credential.signCount(),
      });
    }

    async function signIn(params: Record<string, unknown>): Promise<void> {
      const { t } = spec;
      await t.post(t.accountSessionPath(), {
        params: { account: { email: user.email, password: PASSWORD, ...params } },
      });
    }

    async function expectKeyPage(): Promise<void> {
      const { t } = spec;
      expect(t.response.location).toContain(t.newAccountTwoFactorAuthenticationPath());
      await t.get(t.rootPath());
      expect(await t.currentAccount()).toBeNull();
    }

    async function expectSignedIn(): Promise<void> {
      await spec.t.get(spec.t.rootPath());
      expect((await spec.t.currentAccount())?.id).toBe(user.id);
    }

    it("is asked for the key after a password, when codes are off", async () => {
      await addSecurityKey();
      await user.updateBang({ otp_required_for_login: false });
      await signIn({});
      await expectKeyPage();
    });

    it("is asked for the key after a password and a code", async () => {
      await addSecurityKey();
      await signIn({ otpAttempt: user.currentOtp() });
      await expectKeyPage();
    });

    it("is asked for the key after a password and a backup code", async () => {
      await addSecurityKey();
      await signIn({ otpAttempt: backupCode });
      await expectKeyPage();
    });

    it("signs in with a password and a code when there is no key", async () => {
      await signIn({ otpAttempt: user.currentOtp() });
      await expectSignedIn();
    });
  });
}

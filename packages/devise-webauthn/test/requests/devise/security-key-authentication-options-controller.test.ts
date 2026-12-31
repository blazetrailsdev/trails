import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seconds } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import "../../spec-helper.js";
import { Devise } from "../../../lib/webauthn.js";
import type { Account } from "../../internal/app/models/account.js";
import { createAccount, PASSWORD, requestTest, translate } from "../../support/request-test.js";

describe("Devise::SecurityKeyAuthenticationOptionsController", () => {
  const spec = requestTest();
  let user: Account;

  beforeEach(async () => {
    user = await createAccount();
  });

  afterEach(() => {
    travelBack();
  });

  describe("POST #create", () => {
    beforeEach(async () => {
      const { t } = spec;
      await user.passkeys.createBang({
        external_id: "external-id",
        name: "My Passkey",
        public_key: "public-key",
        sign_count: 0,
      });

      await t.post(t.accountSessionPath(), {
        params: { account: { email: user.email, password: PASSWORD } },
      });
    });

    it("returns authentication options and stores the challenge in the session", async () => {
      const { t } = spec;
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());

      expect(t.response.status).toBe(200);

      const body = t.json();
      expect(Object.keys(body)).toContain("challenge");

      expect(await t.sessionValue("two_factor_authentication_challenge")).toBe(body["challenge"]);
    });

    it("responds with 401 when the pending sign-in has expired", async () => {
      const { t } = spec;
      travelTo(Devise.Webauthn.TwoFactorToken!.expiresIn.fromNow().plus(seconds(1)));
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
        headers: { ACCEPT: "application/json" },
      });
      travelBack();

      expect(t.response.status).toBe(401);
      expect(t.json()["error"]).toBe(translate("devise.failure.sign_in_not_initiated"));
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { WebAuthn } from "@blazetrails/webauthn";
import {
  assertContent,
  assertCurrentPath,
  routes,
  systemSession,
} from "../application-system-test-case.js";
import { Account } from "../internal/app/models/account.js";

describe("SignInWithWebauthn", () => {
  const PASSWORD = "$3cretp@ssword123";
  const session = systemSession();
  let user: Account;

  beforeEach(async () => {
    user = (await Account.createBang({
      email: "testuser1@gmail.com",
      password: PASSWORD,
    })) as Account;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const rememberCookie = (): Promise<string | null> => session.cookie("remember_account_token");

  const signInWithPassword = async (): Promise<void> => {
    await session.fillIn("Email", { with: user.email });
    await session.fillIn("Password", { with: PASSWORD });

    await session.clickButton("Log in");
  };

  describe("sign in using passkeys", () => {
    beforeEach(async () => {
      await session.t.addPasskeyToAuthenticator(session.authenticator, user);
    });

    it("allows to sign in with it and does not set the remember cookie when remember me is not checked", async () => {
      await session.visit(routes.newAccountSessionPath());
      await session.clickButton("Log in with passkeys");

      await assertCurrentPath(session, routes.rootPath());
      await assertContent(session, "Signed in successfully.");
      expect(await rememberCookie()).toBeNull();
    });

    it("allows to sign in with it and sets the remember cookie when remember me is checked", async () => {
      await session.visit(routes.newAccountSessionPath());

      await session.page.locator("#passkey-login input[type=checkbox]").check();
      await session.clickButton("Log in with passkeys");

      await assertCurrentPath(session, routes.rootPath());
      await assertContent(session, "Signed in successfully.");
      expect(isPresent(await rememberCookie())).toBeTruthy();
    });

    it("can use them as second factor authentication", async () => {
      await session.visit(routes.newAccountSessionPath());

      await signInWithPassword();

      await assertCurrentPath(session, routes.newAccountTwoFactorAuthenticationPath());
      await assertContent(session, "Two-factor authentication is required to sign in.");

      await session.clickButton("Use security key");

      await assertCurrentPath(session, routes.rootPath());
      await assertContent(session, "Signed in successfully.");
    });
  });

  describe("sign in with security keys as second factor", () => {
    beforeEach(async () => {
      await session.t.addSecurityKeyToAuthenticator(session.authenticator, user);
    });

    it("can use them as second factor authentication", async () => {
      await session.visit(routes.newAccountSessionPath());

      await signInWithPassword();

      await assertCurrentPath(session, routes.newAccountTwoFactorAuthenticationPath());
      await assertContent(session, "Two-factor authentication is required to sign in.");

      await session.clickButton("Use security key");

      await assertCurrentPath(session, routes.rootPath());
      await assertContent(session, "Signed in successfully.");
      expect(await rememberCookie()).toBeNull();
    });

    describe("when something fails", () => {
      beforeEach(() => {
        vi.spyOn(WebAuthn.configuration().relyingParty, "allowedOrigins", "get").mockReturnValue([
          "http://localhost:5000",
        ]);
      });

      it("renders the two factor authentication page again", async () => {
        await session.visit(routes.newAccountSessionPath());

        await signInWithPassword();

        await assertCurrentPath(session, routes.newAccountTwoFactorAuthenticationPath());
        await assertContent(session, "Two-factor authentication is required to sign in.");

        await session.clickButtonAndWaitForPageLoad("Use security key");

        await assertCurrentPath(session, routes.accountTwoFactorAuthenticationPath());
        await assertContent(session, "Webauthn credential verification failed.");
        await expect
          .element(session.page.getByRole("button", { name: "Use security key" }))
          .toBeVisible();
      });
    });

    describe("when checking the remember_me checkbox", () => {
      it("sets remember cookie when remember me is checked", async () => {
        await session.visit(routes.newAccountSessionPath());

        await session.page.locator("#password-login").getByLabel("Remember me").check();
        await signInWithPassword();

        await assertCurrentPath(session, routes.newAccountTwoFactorAuthenticationPath());
        await assertContent(session, "Two-factor authentication is required to sign in.");

        await session.clickButton("Use security key");

        await assertCurrentPath(session, routes.rootPath());
        await assertContent(session, "Signed in successfully.");
        expect(isPresent(await rememberCookie())).toBeTruthy();
      });
    });
  });
});

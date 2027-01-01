import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { WebAuthn } from "@blazetrails/webauthn";
import {
  assertContent,
  assertCurrentPath,
  assertNoButton,
  assertNoContent,
  routes,
  systemSession,
} from "../application-system-test-case.js";
import { Account } from "../internal/app/models/account.js";

describe("Manage webauthn credentials", () => {
  const NEW_PASSKEY_PATH = routes.newAccountPasskeyPath();
  const NEW_SECURITY_KEY_PATH = routes.newAccountSecondFactorWebauthnCredentialPath();
  const SECURITY_KEYS_SECTION = "div:has-text('Security keys:')";
  const PASSKEYS_SECTION = "div:has-text('Passkeys:')";
  const session = systemSession();
  let user: Account;

  beforeEach(async () => {
    user = (await Account.createBang({
      email: "testuser1@gmail.com",
      password: "password123",
    })) as Account;
    session.t.signIn(user);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const failVerification = (): void => {
    vi.spyOn(WebAuthn.configuration().relyingParty, "allowedOrigins", "get").mockReturnValue([
      "http://localhost:5000",
    ]);
  };

  describe("manages paskeys", () => {
    describe("when user doesn't have passkeys", () => {
      it("allows creating a passkey", async () => {
        await session.visit(NEW_PASSKEY_PATH);

        await session.fillIn("Passkey name", { with: "My Passkey" });
        await session.clickButtonAndWaitForPageLoad("Create Passkey");

        await assertCurrentPath(session, NEW_PASSKEY_PATH);
        await assertContent(session, "Passkey created successfully.");
      });
    });

    describe("when verification fails in the rp", () => {
      beforeEach(failVerification);

      it("fails to create a passkey", async () => {
        await session.visit(NEW_PASSKEY_PATH);

        await session.fillIn("Passkey name", { with: "My Passkey" });
        await session.clickButtonAndWaitForPageLoad("Create Passkey");

        await assertCurrentPath(session, NEW_PASSKEY_PATH);
        await assertContent(session, "Passkey verification failed.");
      });
    });
  });

  describe("manages security keys", () => {
    describe("when user doesn't have security keys", () => {
      it("allows creating a security key", async () => {
        await session.visit(NEW_SECURITY_KEY_PATH);

        await session.fillIn("Security Key name", { with: "My Security Key" });
        await session.clickButtonAndWaitForPageLoad("Create Security Key");

        await assertCurrentPath(session, NEW_SECURITY_KEY_PATH);
        await assertContent(session, "Security Key created successfully.");
      });

      it("does not offer to upgrade a security key that is not discoverable", async () => {
        await session.visit(NEW_SECURITY_KEY_PATH);

        await session.fillIn("Security Key name", { with: "My Security Key" });
        await session.clickButtonAndWaitForPageLoad("Create Security Key");
        await session.visit(routes.rootPath());

        await assertContent(session, "My Security Key", SECURITY_KEYS_SECTION);
        await assertNoButton(session, "Upgrade to Passkey", SECURITY_KEYS_SECTION);
      });
    });

    describe("when verification fails in the rp", () => {
      beforeEach(failVerification);

      it("fails to create a security key", async () => {
        await session.visit(NEW_SECURITY_KEY_PATH);

        await session.fillIn("Security Key name", { with: "My Security Key" });
        await session.clickButtonAndWaitForPageLoad("Create Security Key");

        await assertCurrentPath(session, NEW_SECURITY_KEY_PATH);
        await assertContent(session, "Webauthn credential verification failed.");
      });
    });

    describe("when user has a security key that can sign in as a passkey", () => {
      beforeEach(async () => {
        await session.t.addSecurityKeyToAuthenticator(session.authenticator, user, {
          name: "Existing Key",
          promotable: true,
        });
      });

      it("allows upgrading security key to passkey and signing in with it", async () => {
        await session.visit(routes.rootPath());

        await assertNoContent(session, "Existing Key", PASSKEYS_SECTION);

        await assertContent(session, "Existing Key", SECURITY_KEYS_SECTION);
        await session.clickButtonAndWaitForPageLoad("Upgrade to Passkey");

        await assertCurrentPath(session, routes.rootPath());
        await assertContent(session, "Security Key promoted to passkey successfully.");

        await assertContent(session, "Existing Key", PASSKEYS_SECTION);

        await assertNoContent(session, "Existing Key", SECURITY_KEYS_SECTION);
        await assertNoButton(session, "Upgrade to Passkey", SECURITY_KEYS_SECTION);

        await session.page.context().clearCookies();
        await session.visit(routes.newAccountSessionPath());
        await session.clickButton("Log in with passkeys");

        await assertContent(session, "Signed in successfully.");
      });
    });
  });
});

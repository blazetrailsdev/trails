import { I18n } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import "@blazetrails/devise-security/hooks/paranoid-verification";
import "@blazetrails/devise-security/hooks/password-expirable";
import { Nokogiri } from "@blazetrails/nokogiri";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";

const { User } = await import("../../app/models/user.ts");

const EMAIL = "ada@example.com";
const PASSWORD = "analytical";

describe("ClassicAccountTest", () => {
  let t: ApplicationIntegrationTest;

  const accounts = () =>
    [...Nokogiri.HTML5.parse(t.response.body).css(".site .account span")].map((node) =>
      node.text().trim(),
    );

  const signUp = (attributes: Record<string, string> = {}) =>
    t.post("/users", {
      params: {
        user: { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD, ...attributes },
      },
    });

  const signIn = (password: string) =>
    t.post("/users/sign-in", { params: { user: { email: EMAIL, password } } });

  beforeEach(async () => {
    await User.deleteAll();
    t = new ApplicationIntegrationTest("classic-account");
  });

  it("has every plugin loaded", () => {
    expect(Devise.ALL).toEqual(
      expect.arrayContaining([
        "databaseAuthenticatable",
        "omniauthable",
        "magicLinkAuthenticatable",
        "invitable",
        "secureValidatable",
      ]),
    );
    expect(Devise.mailer).toBe(Devise.Passwordless.Mailer);
    expect(Devise.passwordlessTokenizer).toBe("SignedGlobalIDTokenizer");
    expect(Devise.signOutAllScopes).toBe(false);
    expect(I18n.t("devise.failure.magic_link_invalid")).toBe("Invalid or expired login link.");
    expect(I18n.t("devise.failure.invalid", { authentication_keys: "email" })).toBe(
      "Invalid email or password.",
    );
  });

  it("signs up, signs out and signs in", async () => {
    await t.get("/users/sign-up");
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([]);

    await signUp();
    expect(t.response.status).toBe(303);
    expect(t.response.location).toBe("http://www.example.com/classic-account");
    await t.followRedirectBang();
    expect(t.response.body).toContain("Welcome! You have signed up successfully.");
    expect(accounts()).toEqual([`user: ${EMAIL}`]);

    await t.delete("/users/sign-out");
    expect(t.response.status).toBe(303);
    await t.followRedirectBang();
    expect(t.response.body).toContain("Signed out successfully.");
    expect(accounts()).toEqual([]);

    await t.get("/users/sign-in");
    expect(t.response.status).toBe(200);
    await signIn(PASSWORD);
    await t.followRedirectBang();
    expect(t.response.body).toContain("Signed in successfully.");
    expect(accounts()).toEqual([`user: ${EMAIL}`]);

    await t.get("/users/edit");
    expect(t.response.status).toBe(200);
  });

  it("stays open to an account with an expired password and a code to enter", async () => {
    await signUp();
    await t.delete("/users/sign-out");

    const strict = { isNeedChangePassword: () => true, isNeedParanoidVerification: () => true };
    Object.assign(User.prototype, strict);
    try {
      await signIn(PASSWORD);
      for (const path of ["/", "/classic-account"]) {
        await t.get(path);
        expect(t.response.status).toBe(200);
        expect(accounts()).toEqual([`user: ${EMAIL}`]);
      }
    } finally {
      for (const name of Object.keys(strict)) Reflect.deleteProperty(User.prototype, name);
    }
  });

  it("refuses a sign-up with errors, and a wrong password", async () => {
    await signUp({ passwordConfirmation: "difference" });
    expect(t.response.status).toBe(422);
    expect(await User.count()).toBe(0);

    await signUp();
    await t.delete("/users/sign-out");
    await signIn("difference");
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Invalid email or password.");
    expect(accounts()).toEqual([]);
  });
});

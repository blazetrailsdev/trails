import { I18n } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import "@blazetrails/devise-security/hooks/paranoid-verification";
import "@blazetrails/devise-security/hooks/password-expirable";
import { Nokogiri } from "@blazetrails/nokogiri";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { allMessages, clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";

const { User } = await import("../../app/models/user.ts");

const EMAIL = "ada@example.com";
const PASSWORD = "analytical";

describe("ClassicAccountTest", () => {
  let t: ApplicationIntegrationTest;

  const accounts = () =>
    [...Nokogiri.HTML5.parse(t.response.body).css(".site .account span")].map((node) =>
      node.text()!.trim(),
    );

  const signUp = (attributes: Record<string, string> = {}) =>
    t.post("/users", {
      params: {
        user: { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD, ...attributes },
      },
    });

  const signIn = (password = PASSWORD, attributes: Record<string, string> = {}) =>
    t.post("/users/sign-in", { params: { user: { email: EMAIL, password, ...attributes } } });

  const createUser = (email = EMAIL) =>
    User.createBang({
      email,
      password: PASSWORD,
      passwordConfirmation: PASSWORD,
      confirmed_at: Time.now(),
    });

  const lockAccount = async () => {
    for (let i = 0; i < User.maximumAttempts; i++) await signIn("difference");
  };

  const flash = async (key: string) => (await t.flash()).get(key);

  const submits = () =>
    [...Nokogiri.HTML5.parse(t.response.body).css(".demo button, .demo input[type=submit]")].map(
      (node) => node.get("value") ?? node.text()!.trim(),
    );

  const followMessage = async (subject: string) => {
    const message = await lastMessage();
    expect(message.subject).toBe(subject);
    expect(message.links).toHaveLength(1);
    await t.get(message.links[0]);
    return message.links[0];
  };

  beforeEach(async () => {
    await User.deleteAll();
    await clearMessages();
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
    expect(Devise.reconfirmable).toBe(true);
    expect(I18n.t("devise.failure.magic_link_invalid")).toBe("Invalid or expired login link.");
    expect(I18n.t("devise.failure.invalid", { authentication_keys: "email" })).toBe(
      "Invalid email or password.",
    );
  });

  it("signs up, confirms by email, signs in and signs out", async () => {
    await t.get("/users/sign-up");
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([]);

    await signUp();
    expect(t.response.status).toBe(303);
    await t.followRedirectBang();
    expect(t.response.body).toContain("A message with a confirmation link has been sent");
    expect(accounts()).toEqual([]);

    await signIn();
    expect(await flash("alert")).toBe("You have to confirm your email address before continuing.");

    await followMessage("Confirmation instructions");
    expect(await flash("notice")).toBe("Your email address has been successfully confirmed.");

    await signIn();
    expect(t.response.status).toBe(303);
    expect(t.response.location).toBe("http://www.example.com/classic-account");
    await t.followRedirectBang();
    expect(t.response.body).toContain("Signed in successfully.");
    expect(accounts()).toEqual([`user: ${EMAIL}`]);

    await t.delete("/users/sign-out");
    expect(t.response.status).toBe(303);
    await t.followRedirectBang();
    expect(t.response.body).toContain("Signed out successfully.");
    expect(accounts()).toEqual([]);
  });

  it("resets a forgotten password by email", async () => {
    await createUser();
    await t.post("/users/password", { params: { user: { email: EMAIL } } });

    const link = await followMessage("Reset password instructions");
    expect(t.response.status).toBe(200);

    await t.put("/users/password", {
      params: {
        user: {
          reset_password_token: new URL(link).searchParams.get("reset_password_token"),
          password: "difference",
          passwordConfirmation: "difference",
        },
      },
    });
    expect(await flash("notice")).toBe(
      "Your password has been changed successfully. You are now signed in.",
    );
    expect((await lastMessage()).subject).toBe("Password Changed");

    await t.delete("/users/sign-out");
    await signIn("difference");
    expect(await flash("notice")).toBe("Signed in successfully.");
  });

  it("changes the email once the new one is confirmed, and tells the old one", async () => {
    const user = await createUser();
    await signIn();
    await t.get("/users/edit");
    expect(t.response.status).toBe(200);

    await t.put("/users", {
      params: { user: { email: "countess@example.com", currentPassword: PASSWORD } },
    });
    expect(await flash("notice")).toMatch(/we need to verify your new email address/);
    expect((await user.reload()).email).toBe(EMAIL);

    const messages = await allMessages();
    expect(messages.map(({ subject }) => subject)).toEqual([
      "Email Changed",
      "Confirmation instructions",
    ]);
    expect(messages[0].text).toContain("is being changed to countess@example.com");

    await followMessage("Confirmation instructions");
    expect((await user.reload()).email).toBe("countess@example.com");
  });

  it("changes the password, and says so by email", async () => {
    await createUser();
    await signIn();
    await t.put("/users", {
      params: {
        user: {
          password: "difference",
          passwordConfirmation: "difference",
          currentPassword: PASSWORD,
        },
      },
    });
    expect(await flash("notice")).toBe("Your account has been updated successfully.");
    expect((await lastMessage()).subject).toBe("Password Changed");

    await t.delete("/users/sign-out");
    await signIn("difference");
    expect(await flash("notice")).toBe("Signed in successfully.");
  });

  it("locks the account after five wrong passwords, and unlocks it by email", async () => {
    await createUser();
    await lockAccount();
    expect(await flash("alert")).toBe("Your account is locked.");
    await signIn();
    expect(await flash("alert")).toBe("Your account is locked.");

    await followMessage("Unlock instructions");
    expect(await flash("notice")).toBe(
      "Your account has been unlocked successfully. Please sign in to continue.",
    );
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
  });

  it("sends another unlock message without a security question or a captcha", async () => {
    await createUser();
    await lockAccount();
    await clearMessages();

    await t.get("/users/unlock/new");
    expect(t.response.status).toBe(200);
    expect(t.response.body).not.toMatch(/captcha|security_question/);
    await t.post("/users/unlock", { params: { user: { email: EMAIL } } });
    expect(t.response.location).toBe("http://www.example.com/users/sign-in");

    await followMessage("Unlock instructions");
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
  });

  it("lets the lock run out, on the account this visitor just locked", async () => {
    const user = await createUser();
    await t.get("/classic-account");
    expect(submits()).toEqual([]);

    await lockAccount();
    await t.get("/classic-account");
    expect(submits()).toEqual(["Let the lock run out"]);

    await t.post("/demo/expired-lock");
    await t.followRedirectBang();
    expect(t.response.body).toContain(`The lock on ${EMAIL} has run out.`);
    expect(submits()).toEqual([]);
    expect((await user.reload()).locked_at).not.toBeNull();

    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
    expect((await user.reload()).locked_at).toBeNull();
  });

  it("leaves a lock alone that another visitor caused", async () => {
    const user = await createUser();
    await lockAccount();
    const lockedAt = (await user.reload()).locked_at;

    t = new ApplicationIntegrationTest("another-visitor");
    await signIn("difference");
    expect(await flash("alert")).toBe("Your account is locked.");
    await t.get("/classic-account");
    expect(submits()).toEqual([]);

    await t.post("/demo/expired-lock");
    expect(await flash("alert")).toBe("You have not locked an account in this browser.");
    expect((await user.reload()).locked_at).toEqual(lockedAt);
  });

  it("signs out a visitor whose account another visitor locks", async () => {
    await createUser();
    await signIn();
    const visitor = t;

    t = new ApplicationIntegrationTest("another-visitor");
    await lockAccount();

    t = visitor;
    await t.get("/classic-account");
    expect(t.response.status).toBe(302);
    expect(await flash("alert")).toBe("Your account is locked.");
    await t.get("/classic-account");
    expect(submits()).toEqual([]);
  });

  it("leaves a later lock alone, once the visitor's own lock has ended", async () => {
    const user = await createUser();
    const visitor = t;
    await lockAccount();
    await followMessage("Unlock instructions");

    t = new ApplicationIntegrationTest("another-visitor");
    await lockAccount();
    const lockedAt = (await user.reload()).locked_at;

    t = visitor;
    await t.get("/classic-account");
    expect(submits()).toEqual([]);
    await t.post("/demo/expired-lock");
    expect(await flash("alert")).toBe("You have not locked an account in this browser.");
    expect((await user.reload()).locked_at).toEqual(lockedAt);
  });

  it("times out on the click after pretending to be idle", async () => {
    await createUser();
    await signIn();
    await t.get("/classic-account");
    expect(submits()).toEqual(["Pretend I was idle"]);

    await t.post("/demo/idle-session");
    expect(t.response.status).toBe(200);
    expect(t.response.body).toContain("30 minutes ago");
    expect(accounts()).toEqual([`user: ${EMAIL}`]);

    await t.get("/classic-account");
    await t.followRedirectBang();
    expect(t.response.body).toContain("Your session expired. Please sign in again to continue.");
    expect(accounts()).toEqual([]);
  });

  it("times out on a page that only its layout asks who is signed in", async () => {
    await createUser();
    for (const path of ["/", "/letter-opener"]) {
      await signIn();
      await t.post("/demo/idle-session");
      await t.get(path);
      expect(t.response.location).toBe(`http://www.example.com${path}`);
      await t.followRedirectBang();
      expect(t.response.body).toContain("Your session expired. Please sign in again to continue.");
      expect(accounts()).toEqual([]);
    }
  });

  it("does not time out a remembered session, as the page says", async () => {
    await createUser();
    await signIn(PASSWORD, { rememberMe: "1" });
    await t.get("/classic-account");
    expect(t.response.body).toContain("does not time out");

    await t.post("/demo/idle-session");
    await t.get("/classic-account");
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([`user: ${EMAIL}`]);
  });

  it("asks a signed-out visitor to sign in before pretending to be idle", async () => {
    await t.post("/demo/idle-session");
    expect(t.response.location).toBe("http://www.example.com/users/sign-in");
  });

  it("shows what trackable recorded", async () => {
    await createUser();
    await signIn();
    await t.delete("/users/sign-out");
    await signIn();
    await t.get("/classic-account");

    const rows = [...Nokogiri.HTML5.parse(t.response.body).css(".tracked tr")].map((row) => [
      row.atCss("th")!.text(),
      row.atCss("td")!.text(),
    ]);
    expect(rows).toEqual([
      ["sign_in_count", "2"],
      ["current_sign_in_at", expect.stringMatching(/^\d{4}-/)],
      ["current_sign_in_ip", "127.0.0.1"],
      ["last_sign_in_at", expect.stringMatching(/^\d{4}-/)],
      ["last_sign_in_ip", "127.0.0.1"],
    ]);
  });

  it("deletes the account", async () => {
    await createUser();
    await signIn();
    await t.delete("/users");
    expect(await flash("notice")).toMatch(/^Bye! Your account has been successfully cancelled/);
    expect(await User.count()).toBe(0);
  });

  it("stays open to an account with an expired password and a code to enter", async () => {
    await createUser();

    const strict = { isNeedChangePassword: () => true, isNeedParanoidVerification: () => true };
    Object.assign(User.prototype, strict);
    try {
      await signIn();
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

    await createUser();
    await signIn("difference");
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Invalid email or password.");
    expect(accounts()).toEqual([]);
  });
});

import { months } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { allMessages, clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { Admin } = await import("../../app/models/admin.ts");
const { Plugin } = await import("../../app/models/plugin.ts");
const { SeededAdmin } = await import("../../app/models/seeded-admin.ts");
const { SeededTeammate } = await import("../../app/models/seeded-teammate.ts");

const { SecurityQuestion } = await import("../../app/models/security-question.ts");

const { ANSWER, EMAIL, PASSWORD, QUESTION } = SeededAdmin;
const ACCOUNT = `admin: ${EMAIL}`;
const TEAMMATE = `teammate: ${SeededTeammate.EMAIL}`;
const SIGN_IN = "http://www.example.com/admins/sign-in";
const NEW_UNLOCK = "http://www.example.com/admins/unlock/new";
const VERIFICATION_CODE = "http://www.example.com/admins/verification-code";
const PASSWORD_EXPIRED = "http://www.example.com/admins/password-expired";
const STRICT_ACCOUNT = "http://www.example.com/strict-account";
const passwordNumber = (n: number) => `Gemini-${n}`;

describe("StrictAccountTest", () => {
  let t: ApplicationIntegrationTest;

  const texts = (selector: string) => pageOf(t).texts(selector);
  const accounts = () => pageOf(t).accounts();
  const flash = (key: string) => pageOf(t).flash(key);

  const signIn = (password = PASSWORD) =>
    t.post("/admins/sign-in", { params: { admin: { email: EMAIL, password } } });

  const signInTeammate = () =>
    t.post("/teammates/sign-in", {
      params: { teammate: { email: SeededTeammate.EMAIL, password: SeededTeammate.PASSWORD } },
    });

  const renew = (password: string, currentPassword = PASSWORD) =>
    t.put("/admins/password-expired", {
      params: { admin: { currentPassword, password, passwordConfirmation: password } },
    });

  const changePassword = async (password: string, currentPassword = PASSWORD) => {
    await t.post("/demo/expired-password");
    await renew(password, currentPassword);
  };

  const lock = async () => {
    for (let i = 0; i < Admin.maximumAttempts; i++) await signIn("difference");
    await signIn();
    expect(await flash("alert")).toBe("Your account is locked.");
  };

  const captcha = async () => {
    await t.get("/admins/unlock/new");
    const [, a, b] = texts("label[for=captcha]")[0].match(/^What is (\d) \+ (\d)\?$/)!;
    return Number(a) + Number(b);
  };

  const askForUnlock = (answer: string, sum: number | string) =>
    t.post("/admins/unlock", {
      params: { admin: { email: EMAIL }, security_question_answer: answer, captcha: sum },
    });

  const askForCode = async () => {
    await t.post("/demo/verification-code");
    expect(t.response.status).toBe(200);
    return texts(".code")[0];
  };

  const enterCode = (code: string) =>
    t.put("/admins/verification-code", {
      params: { admin: { paranoid_verification_code: code } },
    });

  const reset = async () => {
    await t.post("/demo/seeded-admin");
    expect(t.response.location).toBe(STRICT_ACCOUNT);
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
    await t.get("/strict-account");
    expect(t.response.status).toBe(200);
    expect(accounts()).toContain(ACCOUNT);
  };

  beforeEach(async () => {
    await clearMessages();
    await SeededAdmin.restore();
    await SeededTeammate.restore();
    t = new ApplicationIntegrationTest("strict-account");
  });

  it("shows the seeded admin's login, which signs in", async () => {
    await t.get("/strict-account");
    expect(t.response.status).toBe(200);
    expect(texts(".seeded td")).toEqual([EMAIL, PASSWORD, QUESTION, ANSWER]);

    await signIn(texts(".seeded td")[1]);
    expect(t.response.location).toBe(STRICT_ACCOUNT);
    await t.followRedirectBang();
    expect(accounts()).toEqual([ACCOUNT]);
    expect(texts(".recorded td")).toEqual([
      expect.stringMatching(/^\d{4}-/),
      expect.stringMatching(/^\d{4}-/),
      "",
    ]);
  });

  it("lists the rules for a password", async () => {
    await t.get("/strict-account");
    expect(texts(".rules li").map((rule) => rule.replace(/\s+/g, " "))).toEqual([
      "It has 6 to 128 characters.",
      "It has at least 1 digit, 1 lower-case letter, 1 upper-case letter and 1 punctuation mark or symbol.",
      "It is not the account's email.",
      "It is not the current password, or one of the 5 before it.",
    ]);
  });

  it("refuses a weak password, the email and the current password", async () => {
    await signIn();
    await t.post("/demo/expired-password");

    for (const [password, message] of [
      ["Ab-1", "Password is too short (minimum is 6 characters)"],
      ["Gemini-x", "Password must contain at least one digit"],
      ["GEMINI-1", "Password must contain at least one lower-case letter"],
      ["gemini-1", "Password must contain at least one upper-case letter"],
      ["Gemini11", "Password must contain at least one punctuation mark or symbol"],
      [EMAIL, "Password must be different than the email."],
      [PASSWORD, "Password must be different than the current password."],
    ]) {
      await renew(password);
      expect(t.response.status).toBe(422);
      expect(texts("#error_explanation li")).toContain(message);
    }
  });

  it("refuses the last five passwords, and accepts an older one", async () => {
    await signIn();
    const passwords = [PASSWORD, ...[1, 2, 3, 4, 5].map(passwordNumber)];
    for (const [i, password] of passwords.entries()) {
      if (i > 0) await changePassword(password, passwords[i - 1]);
    }
    const current = passwords.at(-1)!;

    await t.post("/demo/expired-password");
    for (const password of passwords.slice(0, -1)) {
      await renew(password, current);
      expect(t.response.status).toBe(422);
      expect(texts("#error_explanation li")).toEqual(["Password was used previously."]);
    }

    await renew(passwordNumber(6), current);
    await changePassword(PASSWORD, passwordNumber(6));
    expect(await flash("notice")).toBe("Your new password is saved.");
  });

  it("asks for a new password once it expires, and comes back", async () => {
    await signIn();
    await t.post("/demo/expired-password");
    await t.followRedirectBang();
    expect(t.response.location).toBe(PASSWORD_EXPIRED);
    expect(await flash("alert")).toBe("Your password is expired. Please renew your password.");
    await t.followRedirectBang();
    expect(texts("h2")).toEqual(["Renew your password"]);

    await renew(passwordNumber(1));
    expect(await flash("notice")).toBe("Your new password is saved.");
    expect(t.response.location).toBe(STRICT_ACCOUNT);
    await t.followRedirectBang();
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([ACCOUNT]);
  });

  it("asks for a new password after three months, at sign-in", async () => {
    try {
      travelTo(months(4).fromNow());
      await signIn();
      await t.followRedirectBang();
      expect(t.response.location).toBe(PASSWORD_EXPIRED);
    } finally {
      travelBack();
    }
  });

  it("keeps the rest of the gallery open while the password is expired", async () => {
    await signIn();
    await t.post("/demo/expired-password");
    for (const path of [
      "/",
      "/classic-account",
      "/developer-sign-in",
      "/magic-link",
      "/invitations",
      "/letter-opener",
      ...Plugin.all().flatMap(({ setup, path }) => (setup == null ? [] : [path!])),
    ]) {
      await t.get(path);
      expect(t.response.status, path).toBe(200);
      expect(accounts()).toEqual([ACCOUNT]);
    }
  });

  it("ends the session on the click after another device signs in", async () => {
    await signInTeammate();
    await signIn();
    await t.get("/strict-account");
    expect(t.response.body).toMatch(/signs\s+out the other account types as well/);
    await t.post("/demo/other-device");
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([TEAMMATE, ACCOUNT]);

    await t.get("/strict-account");
    expect(t.response.location).toBe(SIGN_IN);
    await t.followRedirectBang();
    expect(texts(".flash.alert")).toEqual([
      "Your login credentials were used in another browser. Please sign in again to continue in this browser.",
    ]);
    expect(accounts()).toEqual([]);
  });

  it("ends the first of two sessions, and keeps the second", async () => {
    await signInTeammate();
    await signIn();
    const first = t;

    t = new ApplicationIntegrationTest("another-device");
    await signIn();

    const second = t;
    t = first;
    await t.get("/");
    expect(t.response.location).toBe(SIGN_IN);
    expect(await flash("alert")).toMatch(/^Your login credentials were used in another browser\./);
    await t.get("/");
    expect(accounts()).toEqual([]);

    t = second;
    await t.get("/strict-account");
    expect(accounts()).toEqual([ACCOUNT]);
  });

  it("expires the account, which refuses the next sign-in until a reset", async () => {
    await signInTeammate();
    await signIn();
    await t.post("/demo/expired-account");
    await t.followRedirectBang();
    expect(accounts()).toEqual([TEAMMATE]);

    await signIn();
    expect(await flash("alert")).toBe(
      "Your account has expired due to inactivity. Please contact the site administrator.",
    );
    await t.get("/strict-account");
    expect(accounts()).toEqual([TEAMMATE]);

    await reset();
    expect(accounts()).toEqual([TEAMMATE, ACCOUNT]);
  });

  it("locks after five wrong passwords, and a link or a reset unlocks", async () => {
    await lock();
    const message = await lastMessage();
    expect(message.subject).toBe("Unlock instructions");
    await t.get(message.links[0]);
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
    await t.delete("/admins/sign-out");

    await lock();
    await reset();
  });

  it("sends another unlock message for the right answer and sum", async () => {
    await lock();
    await clearMessages();

    await askForUnlock(ANSWER, await captcha());
    expect(t.response.location).toBe(SIGN_IN);
    const message = await lastMessage();
    expect(message.subject).toBe("Unlock instructions");
    await t.get(message.links[0]);
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
  });

  it("sends no unlock message for a wrong answer or a wrong sum", async () => {
    await lock();
    await clearMessages();

    for (const [answer, sumFor, alert] of [
      ["Belka", (sum: number) => sum, "The security question answer was invalid."],
      ["", (sum: number) => sum, "The security question answer was invalid."],
      [ANSWER, (sum: number) => sum + 1, "The captcha input was invalid."],
      [ANSWER, () => "", "The captcha input was invalid."],
    ] as const) {
      await askForUnlock(answer, sumFor(await captcha()));
      expect(t.response.location).toBe(NEW_UNLOCK);
      expect(await flash("alert")).toBe(alert);
    }
    expect(await allMessages()).toEqual([]);
  });

  it("accepts each sum once", async () => {
    await lock();
    const sum = await captcha();
    await askForUnlock(ANSWER, sum);
    await clearMessages();

    await askForUnlock(ANSWER, sum);
    expect(await flash("alert")).toBe("The captcha input was invalid.");
    expect(await allMessages()).toEqual([]);
  });

  it("asks for the code it showed, and the right one opens the page", async () => {
    await signIn();
    const code = await askForCode();
    expect(code).toMatch(/^[0-9a-f]{5}$/);

    await t.get("/strict-account");
    expect(t.response.location).toBe(VERIFICATION_CODE);
    await t.followRedirectBang();
    expect(texts(".flash.alert")).toEqual(["Please enter the code our support team provided"]);
    expect(t.response.body).not.toContain(code);

    await enterCode(code);
    expect(t.response.location).toBe(STRICT_ACCOUNT);
    expect(await flash("notice")).toBe("Verification code accepted");
    await t.followRedirectBang();
    expect(t.response.status).toBe(200);
    expect(texts(".recorded td")[2]).toMatch(/^\d{4}-/);
  });

  it("counts wrong codes, and replaces the code at the fifth attempt", async () => {
    await signIn();
    const code = await askForCode();
    await t.get("/strict-account");
    await t.followRedirectBang();
    const attempts = () => texts(".attempts")[0].replace(/\s+/g, " ");
    const wrong = (n: number) =>
      `Wrong codes so far: ${n}. Attempt 5 is not checked: it replaces the code with a new one, and the count starts again.`;
    expect(attempts()).toBe(wrong(0));

    for (const count of [1, 2, 3, 4, 0]) {
      await enterCode("wrong");
      await t.followRedirectBang();
      expect(t.response.location).toBe(VERIFICATION_CODE);
      await t.followRedirectBang();
      expect(texts(".flash")).toEqual(["Please enter the code our support team provided"]);
      expect(attempts()).toBe(wrong(count));
      if (count > 0) expect(await askForCode()).toBe(code);
      await t.get("/strict-account");
    }

    const replacement = await askForCode();
    expect(replacement).not.toBe(code);
    await enterCode(replacement);
    await t.get("/strict-account");
    expect(t.response.status).toBe(200);
  });

  it("keeps the rest of the gallery open while a code is pending, and a reset clears it", async () => {
    await signIn();
    await askForCode();
    for (const path of ["/", "/classic-account", "/magic-link", "/invitations"]) {
      await t.get(path);
      expect(t.response.status, path).toBe(200);
      expect(accounts()).toEqual([ACCOUNT]);
    }
    await reset();
  });

  it("resets the security question and its answer", async () => {
    await Admin.updateAll({ security_question_id: null, security_question_answer: "Belka" });
    await t.post("/demo/seeded-admin");
    const admin = await Admin.findByBang({ email: EMAIL });
    expect(admin.security_question_answer).toBe(ANSWER);
    const question = await SecurityQuestion.find(admin.security_question_id);
    expect(question.name).toBe(QUESTION);
  });

  it("resets a changed password and forgets the later ones, and sends nothing", async () => {
    await signIn();
    await changePassword(passwordNumber(1));
    await changePassword(passwordNumber(2), passwordNumber(1));
    await clearMessages();

    await reset();
    expect(await allMessages()).toEqual([]);
    await changePassword(passwordNumber(1));
    expect(await flash("notice")).toBe("Your new password is saved.");
  });

  it("resets while the password is expired", async () => {
    await signIn();
    await t.post("/demo/expired-password");
    await reset();
  });

  it("signs every session of the account out on a reset, and no other account", async () => {
    await signInTeammate();
    await signIn();
    const visitor = t;

    t = new ApplicationIntegrationTest("another-visitor");
    await t.post("/demo/seeded-admin");

    t = visitor;
    await t.get("/strict-account");
    expect(t.response.status).toBe(200);
    expect(accounts()).toEqual([TEAMMATE]);
  });

  it("resets a forgotten password by email, under the same rules", async () => {
    await t.post("/admins/password", { params: { admin: { email: EMAIL } } });
    const [link] = (await lastMessage()).links;
    const setPassword = (password: string) =>
      t.put("/admins/password", {
        params: {
          admin: {
            reset_password_token: new URL(link).searchParams.get("reset_password_token"),
            password,
            passwordConfirmation: password,
          },
        },
      });

    await setPassword("gemini-1");
    expect(texts("#error_explanation li")).toEqual([
      "Password must contain at least one upper-case letter",
    ]);
    await setPassword(passwordNumber(1));
    expect(t.response.location).toBe(STRICT_ACCOUNT);
  });

  it("asks a signed-out visitor to sign in before expiring anything", async () => {
    for (const path of [
      "expired-password",
      "other-device",
      "verification-code",
      "expired-account",
    ]) {
      await t.post(`/demo/${path}`);
      expect(t.response.location).toBe(SIGN_IN);
    }
    await t.get("/strict-account");
    expect(texts(".demo form")).toHaveLength(1);
  });

  it("offers no sign-up", async () => {
    await t.get("/admins/sign-up");
    expect(t.response.status).toBe(404);
  });
});

describe("AdminSeedsTest", () => {
  const { env } = Trails;

  beforeEach(() => Admin.destroyAll());
  afterEach(() => {
    Trails.env = env;
  });

  it("creates one admin, except in production", async () => {
    Trails.env = "production";
    await Trails.application.loadSeed();
    expect(await Admin.count()).toBe(0);

    Trails.env = env;
    await Trails.application.loadSeed();
    await Trails.application.loadSeed();
    expect(await Admin.pluck("email")).toEqual([EMAIL]);
    expect(await SecurityQuestion.pluck("name")).toContain(QUESTION);
    expect(await SecurityQuestion.count()).toBe(4);
  });
});

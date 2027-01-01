import { I18n } from "@blazetrails/activesupport";
import { describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import { allMessages, clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { Member } = await import("../../app/models/member.ts");
const { PasskeyUser } = await import("../../app/models/passkey-user.ts");
const { SeededAdmin } = await import("../../app/models/seeded-admin.ts");
const { SeededTeammate } = await import("../../app/models/seeded-teammate.ts");
const { Teammate } = await import("../../app/models/teammate.ts");
const { TwoFactorUser } = await import("../../app/models/two-factor-user.ts");
const { User } = await import("../../app/models/user.ts");

const TRANSLATED = ["es", "fr", "de", "ja"];
/** Words that are the same in English and in another of the languages. */
const SAME = ["", "Email"];
const WORDS = ["h2", "p", "label", "em", "i", "li", "a", "button", "input[type=submit]", ".flash"];
const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const account = { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD };
const member = { email: EMAIL };
const admin = { email: SeededAdmin.EMAIL, password: SeededAdmin.PASSWORD };

/** Goes through every Devise page, notice and message, and returns the words of each. */
async function tour(locale: string): Promise<Map<string, string[]>> {
  await clearMessages();
  for (const model of [User, Member, TwoFactorUser]) await model.deleteAll();
  await PasskeyUser.destroyAll();
  await Teammate.destroyAll();
  await SeededTeammate.restore();
  await SeededAdmin.restore();

  const seen = new Map<string, string[]>();
  const t = new ApplicationIntegrationTest("locales");
  const page = pageOf(t);
  let messages = 0;

  const see = async (step: string) => {
    while (t.response.location != null) await t.followRedirectBang();
    expect.soft(t.response.status, step).toBeLessThan(500);
    expect
      .soft(t.response.body.match(/.*(translation[ _]missing|t\(').*/i)?.[0], step)
      .toBeUndefined();
    expect(page.nodes(".locales [aria-pressed=true]")[0].get("lang")).toBe(locale);
    const isDevise = page.nodes("main > div")[0].get("lang") === locale;
    const words = page
      .nodes(isDevise ? ["title", ...WORDS.map((selector) => `main ${selector}`)].join() : ".flash")
      .map((node) => (node.get("value") ?? node.text()!).trim());
    seen.set(step, words);
    for (const { subject, text } of (await allMessages()).slice(messages)) {
      messages++;
      expect.soft(subject + text, step).not.toMatch(/translation[ _]missing/i);
      const lines = [subject, ...text.split("\n")].map((line) => line.trim());
      seen.set(`${step}: message ${messages}`, lines);
    }
  };
  const get = async (path: string) => (await t.get(path), await see(`GET ${path.split("?")[0]}`));
  const send = async (method: "post" | "put", path: string, params = {}, step = "") => {
    await t[method](path, { params });
    await see(`${method} ${path} ${step}`);
  };
  const follow = async (step: string) => {
    await t.get((await lastMessage()).links[0]);
    await see(step);
  };
  const signOut = async (scope: string) => (await t.delete(`/${scope}/sign-out`), await see(scope));

  await t.put("/language", { params: { locale } });

  for (const path of ["sign-up", "sign-in", "password/new", "confirmation/new", "unlock/new"]) {
    await get(`/users/${path}`);
  }
  await send("post", "/users", {
    user: { email: "ada", password: "a", passwordConfirmation: "b" },
  });
  await send("post", "/users", { user: account }, "again");
  await send("post", "/users/sign-in", { user: account }, "unconfirmed");
  await follow("confirmed");
  await get("/users/edit");
  await get("/users/confirmation?confirmation_token=x");
  await send("post", "/users/sign-in", { user: account });
  await get("/users/edit");
  const changed = { ...account, email: "countess@example.com", currentPassword: PASSWORD };
  await send("put", "/users", { user: changed });
  await send("put", "/users", { user: { ...account, currentPassword: "" } }, "refused");
  await t.post("/demo/idle-session");
  await get("/classic-account");
  await send("post", "/users/password", { user: { email: "nobody@example.com" } }, "unknown");
  await send("post", "/users/password", { user: account });
  await follow("reset");
  await send("put", "/users/password", { user: { ...account, reset_password_token: "x" } });
  for (let i = 0; i <= User.maximumAttempts; i++) {
    await send("post", "/users/sign-in", { user: { ...account, password: "wrong" } }, String(i));
  }
  await follow("unlocked");
  await get("/users/unlock?unlock_token=x");
  const developer = (email: string, step: string) =>
    send("post", "/users/auth/developer/callback", { email }, step);
  await developer("", "no email");
  await developer("grace@example.com", "signed up");
  await signOut("users");
  await send("post", "/users/sign-in", { user: account }, "to link");
  await developer("grace@example.com", "linked elsewhere");
  await developer(EMAIL, "linked");

  await get("/members/sign-up");
  await get("/members/sign-in");
  await send("post", "/members/sign-in", { member }, "unknown");
  await send("post", "/members", { member: { email: "ada" } }, "refused");
  await send("post", "/members", { member });
  await send("post", "/members/sign-in", { member });
  await get("/members/magic-link?member[email]=ada@example.com&member[token]=x");
  await follow("magic link");
  await signOut("members");

  const invite = (email: string, step: string) =>
    send("post", "/teammates/invitation", { teammate: { email } }, step);
  await get("/teammates/sign-in");
  await get("/teammates/invitation/new");
  const { EMAIL: email, PASSWORD: password } = SeededTeammate;
  await send("post", "/teammates/sign-in", { teammate: { email, password } });
  await get("/teammates/invitation/new");
  await invite("ada", "refused");
  await invite(EMAIL, "sent");
  await follow("signed in already");
  await signOut("teammates");
  await follow("invited");
  const invitationToken = page.nodes("input[name='teammate[invitationToken]']")[0].get("value");
  const passwords = { invitationToken, password: PASSWORD, passwordConfirmation: "x" };
  await send("put", "/teammates/invitation", { teammate: passwords }, "refused");
  passwords.passwordConfirmation = PASSWORD;
  await send("put", "/teammates/invitation", { teammate: passwords });
  await get("/teammates/invitation/accept?invitationToken=x");

  const answer = { admin, security_question_answer: SeededAdmin.ANSWER, captcha: "x" };
  await get("/admins/unlock/new");
  await send("post", "/admins/unlock", { ...answer, security_question_answer: "x" }, "answer");
  await send("post", "/admins/unlock", answer);
  await send("post", "/admins/sign-in", { admin });
  await t.post("/demo/expired-password");
  await see("expired password");
  for (const password of ["a", SeededAdmin.PASSWORD, "Gemini-1"]) {
    const renewed = { password, passwordConfirmation: password, currentPassword: admin.password };
    await send("put", "/admins/password-expired", { admin: renewed }, password);
  }
  await t.post("/demo/verification-code");
  await get("/strict-account");
  await t.post("/demo/seeded-admin");
  await send("post", "/admins/sign-in", { admin }, "again");
  await t.post("/demo/expired-account");
  await send("post", "/admins/sign-in", { admin }, "expired");

  await get("/two-factor-users/sign-up");
  await get("/two-factor-users/sign-in");
  await send("post", "/two-factor-users/sign-in", { two_factor_user: account }, "refused");
  await send("post", "/two-factor-users", { two_factor_user: { email: "ada", password: "a" } });
  await send("post", "/two-factor-users", { two_factor_user: account }, "again");

  await get("/passkey-users/sign-up");
  await get("/passkey-users/sign-in");
  await send("post", "/passkey-users", { passkey_user: { email: "ada", password: "a" } });
  await send("post", "/passkey-users", { passkey_user: account }, "again");
  await get("/passkey-users/passkeys/new");
  const prompt = page.nodes("[data-passkey-prompt]")[0];
  seen.set(
    "prompt",
    ["cancelled", "exists", "failed", "insecure", "unsupported"].map((reason) =>
      prompt.get(`data-${reason}`)!,
    ),
  );
  const device = new FakeClient("http://www.example.com");
  const keys = "/passkey-users/second_factor_webauthn_credentials";
  const addKey = async (name: string, rk: boolean) => {
    await t.post("/passkey-users/security_key_registration_options");
    const { challenge } = JSON.parse(t.response.body) as { challenge: string };
    const created = device.create({ challenge, extensions: { credProps: { rk } } });
    await send("post", keys, { name, publicKeyCredential: JSON.stringify(created) }, name);
  };
  await get(`${keys}/new`);
  await addKey("", false);
  await addKey("Key", false);
  const key = (await (await PasskeyUser.findByBang({ email: EMAIL })).webauthnCredentials.first())!;
  await t.patch(`${keys}/${key.id}`);
  await see("a key that cannot be a passkey");
  await signOut("passkey-users");
  await send("post", "/passkey-users/sign-in", { passkey_user: account }, "second step");
  await send("post", "/passkey-users/two_factor_authentication", { publicKeyCredential: "{}" });
  await key.updateBang({ discoverable: true, uv_initialized: true });
  await key.reload();
  await PasskeyUser.updateAll({ webauthn_id: null });
  await key.destroy();
  await t.post("/passkey-users/sign-in", { params: { passkey_user: account } });
  const addPasskey = async (name: string) => {
    await t.post("/passkey-users/passkey_registration_options");
    const { challenge } = JSON.parse(t.response.body) as { challenge: string };
    const publicKeyCredential = JSON.stringify(device.create({ challenge, userVerified: true }));
    await send("post", "/passkey-users/passkeys", { name, publicKeyCredential }, name);
  };
  await addPasskey("");
  await addPasskey("Laptop");
  const passkey = await (await PasskeyUser.findByBang({ email: EMAIL })).passkeys.first();
  await t.delete(`/passkey-users/passkeys/${passkey!.id}`);
  await see("removed a passkey");
  await signOut("passkey-users");
  await t.post("/passkey-users/passkey_authentication_options");
  const { challenge } = JSON.parse(t.response.body) as { challenge: string };
  const publicKeyCredential = JSON.stringify(
    device.get({
      challenge,
      allowCredentials: [passkey!.external_id],
      userVerified: true,
    }),
  );
  await send("post", "/passkey-users/sign-in", { publicKeyCredential }, "refused");

  await t.post("/demo/seeded-admin");
  await t.post("/admins/sign-in", { params: { admin } });
  await t.post("/demo/other-device");
  await t.get("/strict-account");
  await see("another device");
  return seen;
}

describe("LocalesTest", () => {
  it("shows no English and no missing translation in the other languages", async () => {
    const english = await tour("en");
    for (const locale of TRANSLATED) {
      const translated = await tour(locale);
      expect([...translated.keys()]).toEqual([...english.keys()]);
      for (const [step, words] of translated) {
        const same = words.filter((word) => english.get(step)!.includes(word));
        const left = same.filter((word) => !SAME.includes(word));
        expect.soft(left, `${locale}, ${step}`).toEqual([]);
      }
    }
  }, 120_000);

  it("keeps the choice for the session, and refuses a language it does not have", async () => {
    const t = new ApplicationIntegrationTest("locales");
    const heading = async () => (await t.get("/users/sign-in"), pageOf(t).texts("h2")[0]);
    expect(await heading()).toBe("Log in");

    const headers = { referer: "http://www.example.com/users/sign-in" };
    await t.put("/language", { params: { locale: "fr", back: "true" }, headers });
    expect(t.response.location).toBe(headers.referer);
    expect(await heading()).toBe("Connexion");
    await t.put("/language", { params: { locale: "it" } });
    expect(await heading()).toBe("Connexion");
    expect(pageOf(t).texts(".locales [aria-pressed=true]")).toEqual(["Français"]);

    const other = new ApplicationIntegrationTest("locales");
    await other.get("/users/sign-in");
    expect(pageOf(other).texts("h2")[0]).toBe("Log in");
    expect(I18n.locale()).toBe("en");
  });

  it("marks the gallery's own notices as English, and the translated ones with the language", async () => {
    await SeededTeammate.restore();
    const t = new ApplicationIntegrationTest("locales");
    const flashAfter = async (path: string, params = {}) => {
      await t.post(path, { params });
      while (t.response.location != null) await t.followRedirectBang();
      return pageOf(t)
        .nodes(".flash")
        .map((node) => [node.get("lang"), node.text()!.trim()]);
    };
    await t.put("/language", { params: { locale: "fr" } });

    const { EMAIL: email, PASSWORD: password } = SeededTeammate;
    expect(await flashAfter("/demo/seeded-teammate")).toEqual([
      ["en", `${email} has its first password and all its invitations again.`],
    ]);
    expect(await flashAfter("/demo/expired-lock")).toEqual([
      ["en", "You have not locked an account in this browser."],
    ]);
    expect(await flashAfter("/teammates/sign-in", { teammate: { email, password } })).toEqual([
      ["fr", I18n.t("devise.sessions.signed_in", { locale: "fr" })],
    ]);
    await flashAfter("/teammates/invitation", { teammate: { email: EMAIL } });
    const teammate = (await Teammate.findBy({ email }))!;
    const { id } = (await teammate.sentInvitations.pending().first())!;
    expect(await flashAfter(`/invitations/${id}/resend`)).toEqual([
      ["fr", I18n.t("devise.invitations.send_instructions", { locale: "fr", email: EMAIL })],
    ]);
    expect(await flashAfter("/users/auth/developer/callback", { email: "" })).toEqual([
      ["fr", expect.stringContaining("Developer")],
    ]);
  });

  it("writes a message in the language chosen when it was sent", async () => {
    await clearMessages();
    await Member.deleteAll();
    await Member.createBang({ email: EMAIL });
    const t = new ApplicationIntegrationTest("locales");
    for (const locale of ["de", "es"]) {
      await t.put("/language", { params: { locale } });
      await t.post("/members/sign-in", { params: { member: { email: EMAIL } } });
    }
    expect((await allMessages()).map(({ subject }) => subject)).toEqual([
      "Hier ist Ihr magischer Anmeldelink ✨",
      "Aquí tienes tu enlace mágico de acceso ✨",
    ]);
  });
});

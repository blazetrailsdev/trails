import { I18n } from "@blazetrails/activesupport";
import { FakeAuthenticator } from "@blazetrails/webauthn/fake-authenticator.js";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import { WebAuthn } from "@blazetrails/webauthn";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { PasskeyUser } = await import("../../app/models/passkey-user.ts");
const { SeededAdmin } = await import("../../app/models/seeded-admin.ts");
const { SeededTeammate } = await import("../../app/models/seeded-teammate.ts");
const { TwoFactorUser } = await import("../../app/models/two-factor-user.ts");
const { User } = await import("../../app/models/user.ts");
const { WebauthnCredential } = await import("../../app/models/webauthn-credential.ts");

const ORIGIN = "http://www.example.com";
const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const NOT_FOUND = "Your passkey doesn't exist or is not valid.";
const UNVERIFIED = "Passkey verification failed.";

describe("PasskeysTest", () => {
  let t: ApplicationIntegrationTest;
  let page: ReturnType<typeof pageOf>;
  let device: FakeClient;

  const account = () => PasskeyUser.findByBang({ email: EMAIL });

  const signUp = () =>
    t.post("/passkey-users", {
      params: {
        passkey_user: { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD },
      },
    });

  const signOut = () => t.delete("/passkey-users/sign-out");

  const challengeFrom = async (path: string) => {
    await t.post(path, { headers: { accept: "application/json" } });
    return (JSON.parse(t.response.body) as { challenge: string }).challenge;
  };

  const addPasskey = async (name = "My laptop", client = device) => {
    const challenge = await challengeFrom("/passkey-users/passkey_registration_options");
    const publicKeyCredential = JSON.stringify(client.create({ challenge, userVerified: true }));
    await t.post("/passkey-users/passkeys", { params: { name, publicKeyCredential } });
  };

  const accountHandle = async () =>
    WebAuthn.configuration().encoder.decode(String((await account()).webauthn_id));

  const answer = async (client = device) => {
    const challenge = await challengeFrom("/passkey-users/passkey_authentication_options");
    const userHandle = await accountHandle();
    return JSON.stringify(client.get({ challenge, userVerified: true, userHandle }));
  };

  const signInWith = async (publicKeyCredential: string, scope = "passkey-users") => {
    await t.post(`/${scope}/sign-in`, { params: { publicKeyCredential } });
    const alert = page.texts("main > .flash.alert")[0];
    await t.get("/passkeys");
    return page.accounts().length > 0 ? page.accounts().join() : alert;
  };

  beforeEach(async () => {
    await PasskeyUser.destroyAll();
    device = new FakeClient(ORIGIN);
    t = new ApplicationIntegrationTest("passkeys");
    page = pageOf(t);
  });

  it("adds a passkey after a sign-up, then signs in with the passkey alone", async () => {
    await signUp();
    expect(t.response.location).toBe(`${ORIGIN}/passkeys`);
    await t.followRedirectBang();
    expect(page.texts(".status")[0]).toContain("no passkey yet");

    await t.get("/passkey-users/passkeys/new");
    const [element] = page.nodes("form[action='/passkey-users/passkeys'] webauthn-create");
    expect(element.get("data-options-url")).toBe("/passkey-users/passkey_registration_options");

    await addPasskey();
    expect(await page.flash("notice")).toBe("Passkey created successfully.");
    await t.followRedirectBang();
    expect(page.texts(".passkeys li span")).toEqual(["My laptop"]);

    await signOut();
    await t.get("/passkey-users/sign-in");
    expect(page.nodes("form webauthn-get input[type=submit]")).toHaveLength(1);
    expect(await signInWith(await answer())).toBe(`passkey_user: ${EMAIL}`);
  });

  it("lists passkeys by name, and refuses one that was removed", async () => {
    await signUp();
    const phone = new FakeClient(ORIGIN);
    await addPasskey();
    await addPasskey("My phone", phone);
    await t.followRedirectBang();
    expect(page.texts(".passkeys li span")).toEqual(["My laptop", "My phone"]);

    const laptop = (await (await account()).passkeys.findBy({ name: "My laptop" }))!;
    await t.delete(`/passkey-users/passkeys/${laptop.id}`);
    expect(t.response.location).toBe(`${ORIGIN}/passkeys`);
    expect(await page.flash("notice")).toBe("Passkey deleted successfully.");

    await signOut();
    expect(await signInWith(await answer())).toBe(NOT_FOUND);
    expect(await signInWith(await answer(phone))).toBe(`passkey_user: ${EMAIL}`);
  });

  it("refuses a passkey with no name, and one from another origin", async () => {
    await signUp();
    await addPasskey(" ");
    expect(await page.flash("alert")).toBe(UNVERIFIED);
    for (const origin of ["http://127.0.0.1:3000", "https://www.example.com"]) {
      await addPasskey("Elsewhere", new FakeClient(origin));
      expect(await page.flash("alert"), origin).toBe(UNVERIFIED);
    }
    expect(await WebauthnCredential.count()).toBe(0);
  });

  it("refuses a sign-in from another origin", async () => {
    const authenticator = new FakeAuthenticator();
    await signUp();
    await addPasskey("My laptop", new FakeClient(ORIGIN, { authenticator }));
    await signOut();
    const stored = (await (await account()).passkeys.first())!;
    const challenge = await challengeFrom("/passkey-users/passkey_authentication_options");
    const userHandle = await accountHandle();
    const fake = new FakeClient("http://www.example.org", { authenticator });
    const got = fake.get({ challenge, rpId: "www.example.com", userVerified: true, userHandle });
    expect(got.id).toBe(stored.external_id);
    expect(await signInWith(JSON.stringify(got))).toBe(UNVERIFIED);
  });

  it("takes a challenge once, even with the session cookie it was sent with", async () => {
    await signUp();
    await addPasskey();
    await signOut();
    const sent = await answer();
    const cookies = { ...t.cookies.toHash() };
    expect(await signInWith(sent)).toBe(`passkey_user: ${EMAIL}`);

    const thief = new ApplicationIntegrationTest("thief");
    for (const [name, value] of Object.entries(cookies)) thief.cookies.set(name, String(value));
    await thief.post("/passkey-users/sign-in", { params: { publicKeyCredential: sent } });
    expect(thief.response.status).toBe(422);
    await thief.get("/passkeys");
    expect(pageOf(thief).accounts()).toEqual([]);
  });

  it("refuses a sign count that does not go up", async () => {
    await signUp();
    await addPasskey();
    await signOut();
    await (await (await account()).passkeys.first())!.updateBang({ sign_count: 100 });
    expect(await signInWith(await answer())).toBe(UNVERIFIED);
  });

  it("still signs in with the password, and refuses a wrong one", async () => {
    await signUp();
    await addPasskey();
    await signOut();
    const signIn = (password: string) =>
      t.post("/passkey-users/sign-in", { params: { passkey_user: { email: EMAIL, password } } });
    await signIn("difference");
    expect(page.texts("main > .flash.alert")).toEqual(["Invalid email or password."]);
    await signIn(PASSWORD);
    expect(t.response.location).toBe(`${ORIGIN}/passkeys`);
  });

  it("leaves the other account types with their passwords, and gives them no passkey", async () => {
    await User.deleteAll();
    await TwoFactorUser.deleteAll();
    await SeededTeammate.restore();
    await SeededAdmin.restore();
    const email = EMAIL;
    await (await User.createBang({ email, password: PASSWORD })).confirm();
    const twoFactor = await TwoFactorUser.createBang({ email, password: PASSWORD });
    await twoFactor.updateBang({
      otp_secret: TwoFactorUser.generateOtpSecret(),
      otp_required_for_login: true,
    });
    await signUp();
    await addPasskey();
    await signOut();

    for (const scope of ["users", "teammates", "admins", "two-factor-users"]) {
      await signInWith(await answer(), scope);
      const others = page.accounts().filter((line) => !line.startsWith("passkey_user: "));
      expect(others, scope).toEqual([]);
      await signOut();
    }

    const otpAttempt = twoFactor.otp().now();
    for (const [scope, name, login, wrong] of [
      ["users", "user", { email, password: PASSWORD }, { password: "difference" }],
      [
        "teammates",
        "teammate",
        { email: SeededTeammate.EMAIL, password: SeededTeammate.PASSWORD },
        { password: "difference" },
      ],
      [
        "admins",
        "admin",
        { email: SeededAdmin.EMAIL, password: SeededAdmin.PASSWORD },
        { password: "difference" },
      ],
      [
        "two-factor-users",
        "two_factor_user",
        { email, password: PASSWORD, otpAttempt },
        { otpAttempt: "" },
      ],
    ] as const) {
      await t.post(`/${scope}/sign-in`, { params: { [name]: { ...login, ...wrong } } });
      expect(t.response.status, scope).toBe(422);
      await t.post(`/${scope}/sign-in`, { params: { [name]: login } });
      await t.get("/passkeys");
      expect(page.accounts(), scope).toContain(`${name}: ${login.email}`);
    }
  });

  it("covers the gem's warnings, and how to try it without a device", async () => {
    await t.get("/passkeys");
    const warnings = page.texts(".warnings li").join();
    for (const warning of ["HTTPS", "localhost", "cookie", "Sign counts", "every server process"]) {
      expect(warnings.toLowerCase()).toContain(warning.toLowerCase());
    }
    expect(page.texts("section li").join()).toContain("virtual authenticator environment");
    expect(page.texts("h3")).toContain("The passkey stays on your device");

    await t.get("/");
    expect(page.nodes(".plugins a[href='/passkeys']")).toHaveLength(2);
  });

  it("has every message of the gem in each language", () => {
    const keys = (value: unknown, path = ""): string[] =>
      typeof value === "object" && value != null
        ? Object.entries(value).flatMap(([key, child]) => keys(child, `${path}.${key}`))
        : [path];
    const own = Object.entries({
      passkeys: ["passkey_created", "passkey_deleted"],
      failure: ["passkey_not_found", "passkey_verification_failed", "passkey_deletion_failed"],
    }).flatMap(([group, names]) => names.map((name) => `devise.${group}.${name}`));
    for (const locale of ["es", "fr", "de", "ja"]) {
      const security = "devise.second_factor_webauthn_credentials";
      expect(keys(I18n.t(security, { locale })).sort()).toEqual(
        keys(I18n.t(security, { locale: "en" })).sort(),
      );
      for (const key of own) {
        expect(I18n.t(key, { locale }), `${locale}.${key}`).not.toBe(I18n.t(key, { locale: "en" }));
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { Member } = await import("../../app/models/member.ts");
const { PasskeyUser } = await import("../../app/models/passkey-user.ts");
const { Plugin } = await import("../../app/models/plugin.ts");
const { SeededAdmin } = await import("../../app/models/seeded-admin.ts");
const { SeededTeammate } = await import("../../app/models/seeded-teammate.ts");
const { Teammate } = await import("../../app/models/teammate.ts");
const { TwoFactorUser } = await import("../../app/models/two-factor-user.ts");
const { User } = await import("../../app/models/user.ts");

const GALLERY = "Devise gallery";
const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const account = { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD };
const SIGNED_OUT = {
  users: ["sign-up", "sign-in", "password/new", "confirmation/new", "unlock/new"],
  members: ["sign-up", "sign-in"],
  teammates: ["sign-in", "password/new"],
  "two-factor-users": ["sign-up", "sign-in", "password/new", "unlock/new"],
  "passkey-users": ["sign-up", "sign-in", "password/new"],
  everythings: ["sign-up", "sign-in", "password/new", "confirmation/new", "unlock/new"],
  admins: ["sign-in", "password/new", "unlock/new"],
};

describe("TitlesTest", () => {
  it("gives every page a title of its own, followed by the gallery's name", async () => {
    await clearMessages();
    for (const model of [User, Member, TwoFactorUser]) await model.deleteAll();
    await PasskeyUser.destroyAll();
    await Teammate.destroyAll();
    await SeededTeammate.restore();
    await SeededAdmin.restore();

    const t = new ApplicationIntegrationTest("titles");
    const titles = new Map<string, string>();
    const see = (page: string) => {
      expect(t.response.body, page).toContain("<title");
      const [title] = pageOf(t).texts("title");
      const suffix = ` · ${GALLERY}`;
      expect.soft(title.endsWith(suffix) && title.length > suffix.length, page).toBe(true);
      const [same] = [...titles].find(([, other]) => other === title) ?? [];
      expect.soft(same ?? page, title).toBe(page);
      titles.set(page, title);
    };
    const get = async (path: string) => {
      await t.get(path);
      expect(t.response.status, path).toBe(200);
      see(path);
    };
    const signIn = (path: string, params: Record<string, unknown>) =>
      t.post(`/${path}/sign-in`, { params });

    await t.get("/");
    expect(pageOf(t).texts("title")).toEqual([GALLERY]);

    const pages = Plugin.all().flatMap(({ path }) => path ?? []);
    for (const path of new Set([...pages, "/letter-opener", "/everything-account"])) {
      await get(path);
    }
    for (const [scope, paths] of Object.entries(SIGNED_OUT)) {
      for (const path of paths) await get(`/${scope}/${path}`);
    }

    await t.post("/users/password", { params: { user: { email: "nobody@example.com" } } });
    see("/users/password/new");
    await t.post("/users/sign-in", { params: { user: { email: EMAIL, password: "x" } } });
    see("/users/sign-in");
    await t.post("/users", { params: { user: { ...account, email: "ada" } } });
    see("/users/sign-up");
    await t.get("/users/password/edit?reset_password_token=x");
    see("/users/password/edit");
    await (await User.createBang({ email: EMAIL, password: PASSWORD })).confirm();
    await signIn("users", { user: account });
    await get("/users/edit");
    await t.put("/users", { params: { user: { ...account, currentPassword: "" } } });
    see("/users/edit");
    await t.post("/demo/idle-session");
    see("idle");
    await t.get("/");

    const member = { email: EMAIL };
    await t.post("/members", { params: { member } });
    await t.get((await lastMessage()).links[0]);
    await t.post("/demo/expired-magic-link");
    see("expired link");

    const { EMAIL: email, PASSWORD: password } = SeededTeammate;
    await signIn("teammates", { teammate: { email, password } });
    await get("/teammates/invitation/new");
    await t.post("/teammates/invitation", { params: { teammate: { email: EMAIL } } });
    await t.delete("/teammates/sign-out");
    await t.get((await lastMessage()).links[0]);
    see("/teammates/invitation/accept");

    await t.post("/two-factor-users", { params: { two_factor_user: account } });
    await get("/two-factor-users/edit");
    await t.post("/two-factor");
    await t.post("/demo/authenticator-code");
    see("code");
    await t.patch("/two-factor", {
      params: { otpAttempt: (await TwoFactorUser.findByBang({ email: EMAIL })).otp().now() },
    });
    see("backup codes");

    await t.post("/passkey-users", { params: { passkey_user: account } });
    await get("/passkey-users/edit");
    await get("/passkey-users/passkeys/new");
    await get("/passkey-users/second_factor_webauthn_credentials/new");
    await PasskeyUser.updateAll({ webauthn_id: "ada" });
    const passkeyUser = await PasskeyUser.findByBang({ email: EMAIL });
    const key = { external_id: "x", public_key: "x", sign_count: 0, name: "Key" };
    await passkeyUser.secondFactorWebauthnCredentials.createBang(key);
    await t.delete("/passkey-users/sign-out");
    await signIn("passkey-users", { passkey_user: account });
    await get("/passkey-users/two_factor_authentication/new");

    const admin = { email: SeededAdmin.EMAIL, password: SeededAdmin.PASSWORD };
    await signIn("admins", { admin });
    await t.post("/demo/expired-password");
    await get("/admins/password-expired");
    await t.put("/admins/password-expired", { params: { admin: { password: "a" } } });
    see("/admins/password-expired");
    await SeededAdmin.restore();
    await t.delete("/admins/sign-out");
    await signIn("admins", { admin });
    await t.post("/demo/verification-code");
    see("verification code");
    await get("/admins/verification-code");
    await t.post("/demo/other-device");
    see("other device");

    expect(titles.get("/users/sign-in")).toBe(`Log in (User) · ${GALLERY}`);
    expect(titles.get("/admins/sign-in")).toBe(`Log in (Admin) · ${GALLERY}`);
    expect(titles.get("/passkeys")).toBe(`Passkeys · ${GALLERY}`);
  });
});

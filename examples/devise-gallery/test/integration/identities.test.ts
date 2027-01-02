import { days } from "@blazetrails/activesupport";
import { OmniAuth } from "@blazetrails/omniauth";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

for (const name of [
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GITLAB_APPLICATION_ID",
  "GITLAB_SECRET",
  "FACEBOOK_APP_ID",
  "FACEBOOK_APP_SECRET",
]) {
  setEnv(name, "test");
}
const { ApplicationIntegrationTest } = await import("../test-helper.ts");
const { allMessages, clearMessages, lastMessage } =
  await import("../test-helpers/letter-opener-helper.ts");
const { pageOf } = await import("../test-helpers/page-helper.ts");
const { Everything } = await import("../../app/models/everything.ts");
const { Identity } = await import("../../app/models/identity.ts");
const { SeededEverything } = await import("../../app/models/seeded-everything.ts");

const { EMAIL, PASSWORD } = SeededEverything;
const ADA = "ada@example.com";
const PAGE = "http://www.example.com/everything-account";
const LINK = "http://www.example.com/everythings/identities/new";
const ASK_EMAIL = "http://www.example.com/everythings/provider-sign-up/new";
const UID = "1234";
const NAMES = { github: "GitHub", gitlab: "GitLab", facebook: "Facebook" };
type Provider = keyof typeof NAMES;
const PROVIDERS = Object.keys(NAMES) as Provider[];

/**
 * What each strategy makes of its provider's answer. GitHub's has no email unless it is verified, and
 * Facebook's leaves out what is missing.
 */
const ANSWERS: Record<Provider, (email: string | null, isVerified: boolean) => object> = {
  github: (email, isVerified) => ({
    info: { nickname: "ada", name: "Ada", email: isVerified ? email : null },
    extra: {
      rawInfo: { id: 1234, login: "ada" },
      allEmails: [
        { email: "other@example.com", primary: false, verified: true },
        ...(email == null ? [] : [{ email, primary: true, verified: isVerified }]),
      ],
    },
  }),
  gitlab: (email, isVerified) => ({
    info: { username: "ada", name: "Ada", email },
    extra: {
      rawInfo: { id: 1234, email, confirmed_at: isVerified ? "2027-01-01T00:00:00Z" : null },
    },
  }),
  facebook: (email) => ({
    info: { name: "Ada", ...(email != null && { email }) },
    extra: { rawInfo: { id: UID, name: "Ada", ...(email != null && { email }) } },
  }),
};

describe("IdentitiesTest", () => {
  let t: InstanceType<typeof ApplicationIntegrationTest>;
  let page: ReturnType<typeof pageOf>;

  const answer = async (
    provider: Provider,
    email: string | null,
    { uid = UID as string | null, isVerified = true } = {},
  ) => {
    OmniAuth.config().addMock(provider, { uid, ...ANSWERS[provider](email, isVerified) });
    await t.get(`/everythings/auth/${provider}/callback`);
  };
  const signIn = (password = PASSWORD, email = EMAIL) =>
    t.post("/everythings/sign-in", { params: { everything: { email, password } } });
  const signOut = () => t.delete("/everythings/sign-out");
  const confirmLink = (currentPassword: string) =>
    t.post("/everythings/identities", { params: { currentPassword } });
  const signedIn = async () => {
    await t.get("/");
    return page.accounts();
  };
  const identities = async () =>
    (await Identity.order("id").toArray()).map(({ provider, uid }) => `${provider} ${uid}`);
  const SEEDED = `everything_developer ${EMAIL}`;

  beforeAll(() => {
    OmniAuth.config().testMode = true;
  });

  afterAll(() => {
    OmniAuth.config().testMode = false;
  });

  beforeEach(async () => {
    await Everything.destroyAll();
    await SeededEverything.restore();
    await clearMessages();
    t = new ApplicationIntegrationTest("identities");
    page = pageOf(t);
  });

  it("has a button for each provider whose keys are set", async () => {
    await t.get("/everything-account");
    const labels = ["Developer", ...Object.values(NAMES)].map((name) => `Sign in with ${name}`);
    expect(page.texts("section[aria-labelledby=flow] form button")).toEqual(labels);
    await t.get("/everythings/sign-in");
    expect(page.nodes("form[action*='/auth/']").map((form) => form.get("action"))).toEqual(
      ["everything_developer", ...PROVIDERS].map((provider) => `/everythings/auth/${provider}`),
    );
    for (const provider of PROVIDERS) {
      OmniAuth.config().testMode = false;
      try {
        await t.post(`/everythings/auth/${provider}`);
      } finally {
        OmniAuth.config().testMode = true;
      }
      const { hostname, searchParams } = new URL(t.response.location!);
      expect(hostname).toMatch(new RegExp(`^(www\\.)?${provider}\\.com$`));
      expect(searchParams.get("client_id")).toBe("test");
      expect(searchParams.get("redirect_uri")).toBe(
        `http://www.example.com/everythings/auth/${provider}/callback`,
      );
    }
    await t.get("/users/sign-in");
    expect(page.nodes("form[action*='/auth/']").map((form) => form.get("action"))).toEqual([
      "/users/auth/developer",
    ]);
  });

  describe.each(PROVIDERS)("with %s", (provider) => {
    const name = NAMES[provider];
    const failure = (reason: string) =>
      `Could not authenticate you from ${name} because "${reason}".`;

    it("signs in the account the login is linked to, whatever the email is now", async () => {
      const account = await Everything.findByBang({ email: EMAIL });
      await account.identities.createBang({ provider, uid: UID, email: EMAIL });
      await Everything.createBang({ email: ADA, password: PASSWORD });

      for (const email of [EMAIL, "changed@example.com", ADA, null]) {
        await answer(provider, email);
        expect(t.response.location).toBe(PAGE);
        expect(await page.flash("notice")).toBe(`Successfully authenticated from ${name} account.`);
        expect(await signedIn()).toEqual([`everything: ${EMAIL}`]);
        await signOut();
      }
      expect(await Everything.count()).toBe(2);
    });

    it("links a new login only after the account's password", async () => {
      await signIn();
      await answer(provider, ADA);
      expect(t.response.location).toBe(LINK);
      await t.followRedirectBang();
      expect(t.response.status).toBe(200);
      expect(page.texts(".login")).toEqual([ADA]);
      expect(page.texts("title")).toEqual([`Link ${name} · Devise gallery`]);
      expect(await identities()).toEqual([SEEDED]);

      await confirmLink("wrong");
      expect(await page.flash("alert")).toContain("That password is wrong");
      expect(await identities()).toEqual([SEEDED]);
      expect((await Everything.findByBang({ email: EMAIL })).failed_attempts).toBe(1);

      await confirmLink(PASSWORD);
      expect(await page.flash("notice")).toBe(`${ADA} is now linked to this account.`);
      expect(await identities()).toEqual([SEEDED, `${provider} ${UID}`]);
      expect((await Everything.findByBang({ email: EMAIL })).failed_attempts).toBe(0);
      await t.followRedirectBang();
      expect(page.texts(".identities span")).toEqual([`Developer: ${EMAIL}`, `${name}: ${ADA}`]);

      await confirmLink(PASSWORD);
      expect(await page.flash("alert")).toContain("There is no login to link");
      await signOut();
      await answer(provider, ADA);
      expect(await signedIn()).toEqual([`everything: ${EMAIL}`]);
    });

    it("refuses a login that belongs to another account", async () => {
      await answer(provider, ADA);
      await (await Everything.findByBang({ email: ADA })).confirm();
      await signOut();
      await signIn();
      await answer(provider, ADA);
      expect(t.response.location).toBe(PAGE);
      expect(await page.flash("alert")).toBe(failure(`${ADA} already signs in to another account`));
      expect(await signedIn()).toEqual([`everything: ${EMAIL}`]);
      expect((await Identity.findByBang({ provider })).email).toBe(ADA);
    });

    it("neither links nor signs in a new login whose email has an account", async () => {
      await answer(provider, EMAIL.toUpperCase());
      expect(t.response.location).toBe(PAGE);
      expect(await page.flash("alert")).toContain(
        "an account has this email already. Sign in to it first, then link this login",
      );
      expect(await signedIn()).toEqual([]);
      expect(await identities()).toEqual([SEEDED]);
    });

    it("creates an account for an unknown email, confirmed only if the provider checked it", async () => {
      await answer(provider, ADA);
      const ada = await Everything.findByBang({ email: ADA });
      expect(await identities()).toEqual([SEEDED, `${provider} ${UID}`]);
      const isChecked = provider !== "facebook";
      expect(ada.isConfirmed()).toBe(isChecked);
      expect(await signedIn()).toEqual(isChecked ? [`everything: ${ADA}`] : []);
      expect(await allMessages()).toHaveLength(isChecked ? 0 : 1);
      await signOut();

      await ada.destroyBang();
      await clearMessages();
      if (provider === "github") {
        await answer(provider, ADA, { isVerified: false });
        expect(t.response.location).toBe(ASK_EMAIL);
        return;
      }
      await answer(provider, ADA, { isVerified: false });
      expect(await page.flash("notice")).toContain("A message with a confirmation link");
      await answer(provider, ADA, { isVerified: false });
      expect(await signedIn()).toEqual([]);

      await t.get((await lastMessage()).links[0]);
      await answer(provider, ADA, { isVerified: false });
      expect(await signedIn()).toEqual([`everything: ${ADA}`]);
    });

    it("asks for an email the provider did not send, and confirms it by mail", async () => {
      await answer(provider, null);
      expect(t.response.location).toBe(ASK_EMAIL);
      await t.followRedirectBang();
      expect(page.texts("h1")).toEqual(["Your email"]);
      expect(page.texts("title")).toEqual(["Your email · Devise gallery"]);
      expect(page.nodes("main p a[href='/everythings/sign-in']")).toHaveLength(1);

      const send = (email: string) =>
        t.post("/everythings/provider-sign-up", { params: { email } });
      for (const [email, reason] of [
        ["", "Email can't be blank"],
        ["ada", "Email is invalid"],
        [EMAIL, "Email has already been taken"],
      ]) {
        await send(email);
        expect(t.response.status).toBe(422);
        expect(page.texts(".errors li")).toContain(reason);
      }
      expect(await identities()).toEqual([SEEDED]);

      await send(ADA);
      expect(t.response.location).toBe(PAGE);
      await answer(provider, null);
      expect(await signedIn()).toEqual([]);
      await t.get((await lastMessage()).links[0]);
      await answer(provider, null);
      expect(await signedIn()).toEqual([`everything: ${ADA}`]);

      await signOut();
      await send("grace@example.com");
      expect(await page.flash("alert")).toContain("There is no login that needs an email");
      expect(await Everything.count()).toBe(2);
    });

    it("lets a visitor correct the email, until the account is confirmed", async () => {
      const send = (email: string) =>
        t.post("/everythings/provider-sign-up", { params: { email } });
      await answer(provider, null);
      await send("adda@example.com");
      await answer(provider, null);
      expect(t.response.location).toBe(ASK_EMAIL);
      await send("ada");
      expect(t.response.status).toBe(422);
      expect(await Everything.isExists({ email: "adda@example.com" })).toBe(true);

      await send(ADA);
      expect(await Everything.isExists({ email: "adda@example.com" })).toBe(false);
      expect(await identities()).toEqual([SEEDED, `${provider} ${UID}`]);
      await t.get((await lastMessage()).links[0]);
      await answer(provider, null);
      expect(await signedIn()).toEqual([`everything: ${ADA}`]);
    });

    it("replaces an account nobody confirmed once the provider sends another email", async () => {
      await answer(provider, null);
      await t.post("/everythings/provider-sign-up", { params: { email: "adda@example.com" } });
      await answer(provider, EMAIL);
      expect(await page.flash("alert")).toContain("an account has this email already");
      expect(await Everything.isExists({ email: "adda@example.com" })).toBe(true);

      await answer(provider, ADA);
      expect(await Everything.isExists({ email: "adda@example.com" })).toBe(false);
      const ada = await Everything.findByBang({ email: ADA });
      expect(ada.isConfirmed()).toBe(provider !== "facebook");
      expect(await identities()).toEqual([SEEDED, `${provider} ${UID}`]);
    });

    it("confirms an account once the provider has checked its email", async () => {
      await answer(provider, null);
      await t.post("/everythings/provider-sign-up", { params: { email: ADA } });
      await answer(provider, ADA);
      const isChecked = provider !== "facebook";
      expect(await signedIn()).toEqual(isChecked ? [`everything: ${ADA}`] : []);
      expect(await Everything.count()).toBe(2);
    });

    it("unlinks the login of whoever typed the email when its owner resets the password", async () => {
      await answer(provider, null);
      await t.post("/everythings/provider-sign-up", { params: { email: ADA } });
      const token = await (
        await Everything.findByBang({ email: ADA })
      ).sendResetPasswordInstructions();
      await t.put("/everythings/password", {
        params: {
          everything: {
            reset_password_token: token,
            password: PASSWORD,
            passwordConfirmation: PASSWORD,
          },
        },
      });
      expect(await identities()).toEqual([SEEDED]);
      await (await Everything.findByBang({ email: ADA })).confirm();

      await answer(provider, null);
      expect(t.response.location).toBe(ASK_EMAIL);
      expect(await signedIn()).toEqual([]);
      await signIn(PASSWORD, ADA);
      expect(await signedIn()).toEqual([`everything: ${ADA}`]);
    });

    it("refuses an answer with no ID", async () => {
      await answer(provider, ADA, { uid: null });
      expect(await page.flash("alert")).toBe(failure("your provider sent no ID"));
      expect(await Everything.count()).toBe(1);
    });

    it("unlinks a login, but not the last way in", async () => {
      await answer(provider, ADA);
      const ada = await Everything.findByBang({ email: ADA });
      await ada.confirm();
      await answer(provider, ADA);
      const [login] = await ada.identities.toArray();
      const unlink = (id: unknown) => t.delete(`/everythings/identities/${id}`);

      await unlink(login.id);
      expect(await page.flash("alert")).toContain("no other way in");
      await ada.identities.createBang({ provider: "gone", uid: UID });
      await unlink(login.id);
      expect(await page.flash("alert")).toContain("no other way in");

      await ada.identities.createBang({ provider: "everything_developer", uid: ADA });
      await unlink(login.id);
      expect(await page.flash("notice")).toContain("no longer signs in");
      expect(await ada.identities.where({ provider }).isExists()).toBe(false);

      await ada.identities.destroyAll();
      const keys = ["a", "b"].map((external_id) => ({
        ...{ external_id, public_key: "x", sign_count: 0, name: "Key" },
      }));
      const [first, last] = [
        await ada.passkeys.createBang(keys[0]),
        await ada.passkeys.createBang(keys[1]),
      ];
      const removePasskey = (id: unknown) => t.delete(`/everythings/passkeys/${id}`);
      await removePasskey(first.id);
      expect(await ada.passkeys.count()).toBe(1);
      await removePasskey(last.id);
      expect(await page.flash("alert")).toContain("the only way in");
      expect(await ada.passkeys.count()).toBe(1);

      await ada.identities.createBang({ provider, uid: UID });
      const key = await ada.secondFactorWebauthnCredentials.createBang({
        ...{ external_id: "c", public_key: "x", sign_count: 0, name: "Key" },
      });
      await removePasskey(last.id);
      expect(await page.flash("alert")).toContain("the only way in");
      await key.destroyBang();
      await ada.updateColumns({ otp_required_for_login: true });
      await removePasskey(last.id);
      expect(await page.flash("alert")).toContain("the only way in");
      await ada.updateColumns({ otp_required_for_login: false });
      await removePasskey(last.id);
      expect(await ada.passkeys.count()).toBe(0);
      await signOut();
      await answer(provider, ADA);
      expect(await signedIn()).toEqual([`everything: ${ADA}`]);

      const other = await Identity.findByBang({ uid: EMAIL });
      await unlink(other.id);
      expect(t.response.status).toBe(404);
      expect(await Identity.isExists({ uid: EMAIL })).toBe(true);
    });
  });

  it("keeps a login that waits from another account, and for ten minutes only", async () => {
    await Everything.createBang({ email: ADA, password: PASSWORD, confirmed_at: days(1).ago() });
    await signIn();
    await answer("github", "octo@example.com");
    await signOut();
    await signIn(PASSWORD, ADA);
    await t.get("/everythings/identities/new");
    expect(t.response.location).toBe(PAGE);

    await answer("github", "octo@example.com");
    const session = await t.session();
    const pending = (await session.get("devise.pending_login")) as { at: number };
    expect(pending.at).toBeGreaterThan(0);
    const { PendingLogin } = await import("../../app/models/pending-login.ts");
    const late = new Map([["devise.pending_login", { ...pending, at: pending.at - 601 }]]);
    const { id } = await Everything.findByBang({ email: ADA });
    expect(await PendingLogin.find(session, id)).toMatchObject({ provider: "github" });
    expect(await PendingLogin.find(late, id)).toBeNull();
  });

  it("removes the last login of an account with a password", async () => {
    await signIn();
    const login = await Identity.findByBang({ uid: EMAIL });
    await t.delete(`/everythings/identities/${login.id}`);
    expect(await identities()).toEqual([]);
    await signOut();
    await signIn();
    expect(await signedIn()).toEqual([`everything: ${EMAIL}`]);
  });

  it("always makes a password that passes secureValidatable", async () => {
    for (let i = 0; i < 50; i++) {
      const login = { provider: "github", uid: String(i), email: ADA, isEmailVerified: true };
      const everything = Everything.fromLogin(login);
      expect(await everything.isValid(), everything.errors.fullMessages.join()).toBe(true);
    }
  });

  it("never asks for a new password that was not set, and lets the visitor set one", async () => {
    await answer("github", ADA);
    const ada = await Everything.findByBang({ email: ADA });
    const age = () => ada.updateColumns({ password_changed_at: days(120).ago() });
    await age();
    await signOut();
    await answer("github", ADA);
    await t.get("/everything-account");
    expect(t.response.status).toBe(200);
    expect(page.texts(".password").join()).toContain("You have not set one");

    await answer("gitlab", ADA);
    await t.followRedirectBang();
    expect(page.nodes("input[type=password]")).toHaveLength(0);
    await confirmLink("");
    expect(await Identity.isExists({ provider: "gitlab" })).toBe(false);

    await t.post("/everythings/password-message");
    expect(await signedIn()).toEqual([]);
    await t.get((await lastMessage()).links[0]);
    expect(t.response.status).toBe(200);
    const reset_password_token = page
      .nodes("input[name='everything[reset_password_token]']")[0]
      .get("value");
    const passwords = { password: PASSWORD, passwordConfirmation: PASSWORD };
    await t.put("/everythings/password", {
      params: { everything: { reset_password_token, ...passwords } },
    });
    await signIn(PASSWORD, ADA);
    expect(await signedIn()).toEqual([`everything: ${ADA}`]);
    await t.get("/everything-account");
    expect(page.texts(".password")).toEqual(["You have set one."]);

    await signOut();
    await age();
    await answer("github", ADA);
    await t.get("/everything-account");
    expect(t.response.location).toBe("http://www.example.com/everythings/password-expired");
  });
});

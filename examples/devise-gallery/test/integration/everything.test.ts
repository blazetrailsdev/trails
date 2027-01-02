import { ActionController } from "@blazetrails/actionpack";
import { days } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { Everything } = await import("../../app/models/everything.ts");
const { SeededEverything } = await import("../../app/models/seeded-everything.ts");

const { EMAIL, PASSWORD } = SeededEverything;
const ORIGIN = "http://www.example.com";
const BACKUP_CODE = "backup-code";
const PAGE = `${ORIGIN}/everything-account`;
const KEYS = "/everythings/second_factor_webauthn_credentials";
const START = "/everythings/auth/everything_developer";
const REFUSED = "this way in does not ask for it";

type State = "codes" | "key" | "locked" | "unconfirmed" | "expired password" | "expired account";
/** Signed in, signed in but asked for a new password, sent to the key step, or refused with words. */
type Outcome = "in" | "new password" | "key step" | string;

describe("EverythingTest", () => {
  let t: ApplicationIntegrationTest;
  let device: FakeClient;
  const account = () => Everything.findByBang({ email: EMAIL });
  const login = { email: EMAIL, password: PASSWORD };

  beforeEach(async () => {
    await SeededEverything.restore();
    device = new FakeClient(ORIGIN);
    t = new ApplicationIntegrationTest("everything");
  });

  const isSignedIn = async (browser = t) => {
    await browser.get("/");
    return pageOf(browser).accounts().includes(`everything: ${EMAIL}`);
  };
  const signIn = (params: Record<string, unknown> = {}, browser = t) =>
    browser.post("/everythings/sign-in", { params: { everything: { ...login, ...params } } });
  const challengeFrom = async (path: string) => {
    await t.post(`/everythings/${path}`);
    return (JSON.parse(t.response.body) as { challenge: string }).challenge;
  };
  const code = async () => (await account()).otp().now();

  const addKey = async (path: string, options: string) => {
    const challenge = await challengeFrom(options);
    const publicKeyCredential = JSON.stringify(device.create({ challenge, userVerified: true }));
    await t.post(path, { params: { name: "Key", publicKeyCredential } });
  };
  const addSecurityKey = () => addKey(KEYS, "security_key_registration_options");
  const answer = async (options: string) => {
    const challenge = await challengeFrom(options);
    const [{ external_id }] = await (await account()).webauthnCredentials.toArray();
    const userHandle = Buffer.from(String((await account()).webauthn_id), "base64url");
    const allowCredentials = [external_id];
    return JSON.stringify(
      device.get({ challenge, allowCredentials, userHandle, userVerified: true }),
    );
  };
  const useKey = async () =>
    t.post("/everythings/two_factor_authentication", {
      params: { publicKeyCredential: await answer("security_key_authentication_options") },
    });
  const turnCodesOn = async () => {
    const everything = await account();
    everything.otp_secret = Everything.generateOtpSecret();
    everything.otp_required_for_login = true;
    await everything.saveBang();
    const [backup] = everything.generateOtpBackupCodesBang();
    await everything.saveBang();
    return backup;
  };

  const states: Record<State, () => Promise<unknown>> = {
    codes: async () => (backupCode = await turnCodesOn()),
    key: async () => {
      await signIn();
      await addSecurityKey();
      await t.delete("/everythings/sign-out");
    },
    locked: async () => (await account()).updateColumns({ locked_at: Temporal.Now.instant() }),
    unconfirmed: async () => (await account()).updateColumns({ confirmed_at: null }),
    "expired password": async () =>
      (await account()).updateColumns({ password_changed_at: days(120).ago() }),
    "expired account": async () =>
      (await account()).updateColumns({ last_activity_at: Everything.expireAfter.ago() }),
  };
  let backupCode = BACKUP_CODE;
  let invitationToken: string | null = null;

  const ways: Record<string, (state: State) => Promise<unknown>> = {
    password: () => signIn(),
    "password and code": async (state) =>
      signIn({ otpAttempt: state === "codes" ? await code() : "123456" }),
    "backup code": () => signIn({ otpAttempt: backupCode }),
    "magic link": async () => {
      const token = (await account()).encodePasswordlessToken();
      await t.get("/everythings/magic-link", { params: { everything: { email: EMAIL, token } } });
    },
    passkey: async () =>
      t.post("/everythings/sign-in", {
        params: { publicKeyCredential: await answer("passkey_authentication_options") },
      }),
    OmniAuth: () => t.post(`${START}/callback`, { params: { email: EMAIL } }),
    invitation: async () => {
      const passwords = { password: "Mercury-6", passwordConfirmation: "Mercury-6" };
      await t.put("/everythings/invitation", {
        params: { everything: { invitationToken, ...passwords } },
      });
    },
    reset: async () => {
      const reset_password_token = await (await account()).sendResetPasswordInstructions();
      const passwords = { password: "Mercury-6", passwordConfirmation: "Mercury-6" };
      await t.put("/everythings/password", {
        params: { everything: { reset_password_token, ...passwords } },
      });
    },
    "remember me": () => t.get("/"),
  };

  const LOCKED = "Your account is locked.";
  const UNCONFIRMED = "You have to confirm your email address before continuing.";
  const EXPIRED =
    "Your account has expired due to inactivity. Please contact the site administrator.";
  const others = {
    locked: LOCKED,
    unconfirmed: UNCONFIRMED,
    "expired password": "new password",
    "expired account": EXPIRED,
  };
  const reset = "Your password has been changed successfully.";
  const expected: Record<string, Record<State, Outcome>> = {
    password: { codes: "Invalid email or password.", key: "key step", ...others },
    "password and code": { codes: "in", key: "key step", ...others },
    "backup code": { codes: "in", key: "key step", ...others },
    "magic link": {
      codes: REFUSED,
      key: REFUSED,
      ...others,
      locked: "Invalid or expired login link.",
    },
    passkey: { codes: "in", key: "in", ...others },
    OmniAuth: { codes: REFUSED, key: REFUSED, ...others },
    invitation: {
      codes: REFUSED,
      key: REFUSED,
      ...others,
      unconfirmed: "in",
      "expired password": "in",
    },
    reset: {
      codes: reset,
      key: reset,
      locked: reset,
      unconfirmed: reset,
      "expired password": reset,
      "expired account": reset,
    },
    "remember me": { codes: "in", key: "in", ...others, locked: "" },
  };

  const outcome = async (): Promise<Outcome> => {
    const isKeyStep = t.response.location?.endsWith("/two_factor_authentication/new");
    while (t.response.location != null) await t.followRedirectBang();
    const words = pageOf(t).texts("main > .flash").join();
    if (!(await isSignedIn())) return isKeyStep ? "key step" : words;
    await t.get("/everythings/password-expired");
    return t.response.status === 200 ? "new password" : "in";
  };

  it("keeps the session in another browser when a sign-in is refused", async () => {
    await turnCodesOn();
    const other = new ApplicationIntegrationTest("other");
    await signIn({ otpAttempt: await code(), rememberMe: "1" }, other);
    expect(await isSignedIn(other)).toBe(true);

    for (const way of ["password", "magic link", "OmniAuth"]) {
      await ways[way]("codes");
      expect(await isSignedIn(), way).toBe(false);
      expect(await isSignedIn(other), way).toBe(true);
    }
    const cookie = other.cookies.toHash().remember_everything_token as string;
    t.cookies.set("remember_everything_token", cookie);
    expect(await isSignedIn()).toBe(true);
  });

  it.each(["codes", "key"])(
    "ends remember-me cookies when it is turned on with %s",
    async (state) => {
      await signIn({ rememberMe: "1" });
      const cookie = t.cookies.toHash().remember_everything_token as string;
      const other = new ApplicationIntegrationTest("other");
      other.cookies.set("remember_everything_token", cookie);
      expect(await isSignedIn(other)).toBe(true);

      await isSignedIn();
      await signIn();
      if (state === "codes") await turnCodesOn();
      else await addSecurityKey();
      const late = new ApplicationIntegrationTest("late");
      late.cookies.set("remember_everything_token", cookie);
      expect(await isSignedIn(late)).toBe(false);
    },
  );

  it("locks after five bad passwords, each counted twice, and never for a magic link", async () => {
    for (let i = 1; i < Everything.maximumAttempts / 2; i++) await signIn({ password: "wrong" });
    expect((await account()).failed_attempts).toBe(8);
    await ways["magic link"]("locked");
    expect(await isSignedIn()).toBe(true);
    await t.delete("/everythings/sign-out");

    for (let i = 0; i < 20; i++) {
      await t.get("/everythings/magic-link", {
        params: { everything: { email: EMAIL, token: "x" } },
      });
    }
    expect(await account()).toMatchObject({ failed_attempts: 0, locked_at: null });
    for (let i = 0; i < Everything.maximumAttempts / 2; i++) await signIn({ password: "wrong" });
    expect((await account()).isAccessLocked()).toBe(true);
  });

  it("says why OmniAuth did not sign in, on this account type's own page", async () => {
    const failure = (reason: string) =>
      `Could not authenticate you from Developer because "${reason}".`;
    ActionController.Base.allowForgeryProtection = true;
    try {
      await t.post(START);
    } finally {
      ActionController.Base.allowForgeryProtection = false;
    }
    expect(t.response.location).toBe(PAGE);
    expect(await pageOf(t).flash("alert")).toBe(
      failure("Actioncontroller::invalidauthenticitytoken"),
    );

    await t.post(`${START}/callback`, { params: { email: "" } });
    expect(t.response.location).toBe(PAGE);
    expect(await pageOf(t).flash("alert")).toBe(failure("you gave no email"));

    await t.post(`${START}/callback`, { params: { email: " Katherine@Example.com" } });
    expect(await isSignedIn()).toBe(true);
  });

  it("links to OmniAuth only where Devise has the provider, which production does not", async () => {
    const links = async () => {
      const actions = [];
      for (const path of ["/everythings/sign-in", "/everything-account"]) {
        await t.get(path);
        expect(t.response.status).toBe(200);
        const forms = pageOf(t).nodes("form[action*='/auth/']");
        actions.push(...forms.map((form) => form.get("action")));
      }
      return actions;
    };
    expect(await links()).toEqual([START, START]);
    const { everything_developer } = Devise.omniauthConfigs;
    delete Devise.omniauthConfigs.everything_developer;
    try {
      expect(await links()).toEqual([]);
    } finally {
      Devise.omniauthConfigs.everything_developer = everything_developer;
    }
  });

  it("keeps remember-me cookies after a sign-out when Devise is set to", async () => {
    Everything.expireAllRememberMeOnSignOut = false;
    try {
      await signIn({ rememberMe: "1" });
      await t.delete("/everythings/sign-out");
      expect((await account()).remember_created_at).not.toBeNull();
    } finally {
      Everything.expireAllRememberMeOnSignOut = true;
    }
  });

  it("keeps the password rules, and returns the password it was given", async () => {
    expect(new Everything({ password: PASSWORD }).password).toBe(PASSWORD);
    const everything = await account();
    for (const [password, passwordConfirmation] of [
      ["a", "a"],
      [PASSWORD, "x"],
      [EMAIL, EMAIL],
    ]) {
      everything.assignAttributes({ password, passwordConfirmation });
      expect(await everything.isValid(), password).toBe(false);
    }
    expect(await new Everything({ email: "ada@example.com" }).isValid()).toBe(false);
    expect(await (await account()).isValid()).toBe(true);

    const reset_password_token = await (await account()).sendResetPasswordInstructions();
    const passwords = { password: PASSWORD, passwordConfirmation: PASSWORD };
    await t.put("/everythings/password", {
      params: { everything: { reset_password_token, ...passwords } },
    });
    expect(t.response.status).toBe(422);
    expect(pageOf(t).texts("main li").join()).toContain("was used previously");
  });

  for (const [way, outcomes] of Object.entries(expected)) {
    for (const [state, wanted] of Object.entries(outcomes) as [State, Outcome][]) {
      it(`answers a ${way} sign-in for an account with this state: ${state}`, async () => {
        const isRemembered = way === "remember me" && !["codes", "key"].includes(state);
        if (way === "passkey") {
          await signIn();
          await addKey("/everythings/passkeys", "passkey_registration_options");
          if (state === "key") await addSecurityKey();
          await t.delete("/everythings/sign-out");
        }
        if (way === "invitation") {
          await Everything.destroyAll();
          invitationToken = (await Everything.inviteBang({ email: EMAIL })).rawInvitationToken;
        }
        if (way === "invitation" && state === "key") {
          const key = { external_id: "x", public_key: "x", sign_count: 0, name: "Key" };
          await (await account()).secondFactorWebauthnCredentials.createBang(key);
        } else if (!isRemembered && !(way === "passkey" && state === "key")) {
          await states[state]();
        }
        if (way === "remember me") {
          await signIn({ rememberMe: "1", ...(state === "codes" && { otpAttempt: await code() }) });
          if (state === "key") await useKey();
          const cookie = t.cookies.toHash().remember_everything_token as string;
          t = new ApplicationIntegrationTest("everything");
          t.cookies.set("remember_everything_token", cookie);
          if (isRemembered) await states[state]();
        }
        if (way !== "remember me") expect(await isSignedIn()).toBe(false);
        await ways[way](state);
        const got = await outcome();
        if (wanted === "") expect(got).toBe("");
        else expect(got).toContain(wanted);
      });
    }
  }
});

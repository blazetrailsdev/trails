import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { TwoFactorUser } = await import("../../app/models/two-factor-user.ts");

const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const REFUSED = "Invalid email, password or code.";

describe("TwoFactorTest", () => {
  let t: ApplicationIntegrationTest;
  let page: ReturnType<typeof pageOf>;

  const account = () => TwoFactorUser.findByBang({ email: EMAIL });

  const signUp = () =>
    t.post("/two-factor-users", {
      params: {
        two_factor_user: { email: EMAIL, password: PASSWORD, passwordConfirmation: PASSWORD },
      },
    });

  const signOut = () => t.delete("/two-factor-users/sign-out");

  const signIn = async (otpAttempt?: string, password = PASSWORD) => {
    await t.post("/two-factor-users/sign-in", {
      params: {
        two_factor_user: { email: EMAIL, password, ...(otpAttempt == null ? {} : { otpAttempt }) },
      },
    });
    const alert = page.texts(".flash.alert")[0];
    await t.get("/two-factor");
    return page.accounts().length === 1 ? "signed in" : alert;
  };

  /** Two-factor accepts a code 30 seconds early, so a test has a second one without waiting. */
  const codes = async () => {
    const otp = (await account()).otp();
    const now = Time.now();
    return [now, now.plus(30)].map((time) => otp.at(time));
  };

  const wrongCode = async () => {
    const otp = (await account()).otp();
    const near = [-60, -30, 0, 30, 60].map((seconds) => otp.at(Time.now().plus(seconds)));
    return ["000000", "111111", "222222", "333333", "444444", "555555"].find(
      (code) => !near.includes(code),
    )!;
  };

  /** Signs up and turns two-factor on. Returns the code that is left, and the backup codes. */
  const turnOn = async () => {
    await signUp();
    await t.post("/two-factor");
    const [used, unused] = await codes();
    await t.patch("/two-factor", { params: { otpAttempt: used } });
    return { used, unused, backupCodes: page.texts(".backup-codes code") };
  };

  beforeEach(async () => {
    await TwoFactorUser.deleteAll();
    await clearMessages();
    t = new ApplicationIntegrationTest("two-factor");
    page = pageOf(t);
  });

  it("turns two-factor on only once a code from the QR code's secret is accepted", async () => {
    await signUp();
    await t.followRedirectBang();
    expect(page.texts(".status")[0]).toContain("off");

    await t.post("/two-factor");
    await t.followRedirectBang();
    expect(page.nodes(".qr-code svg path")).toHaveLength(1);
    expect(page.texts("code.secret")).toEqual([(await account()).otp_secret]);

    await t.patch("/two-factor", { params: { otpAttempt: await wrongCode() } });
    expect(await page.flash("alert")).toContain("still off");
    expect((await account()).otp_required_for_login).toBe(false);
    await signOut();
    expect(await signIn()).toBe("signed in");

    await t.patch("/two-factor", { params: { otpAttempt: (await codes())[0] } });
    expect(t.request.filteredParameters().otpAttempt).toBe("[FILTERED]");
    expect((await account()).otp_required_for_login).toBe(true);
    await t.get("/two-factor");
    expect(page.texts(".status")[0]).toContain("on");
  });

  it("asks for a code at sign-in, and refuses a wrong one and a used one", async () => {
    const { used, unused } = await turnOn();
    await signOut();
    await t.get("/two-factor-users/sign-in");
    expect(page.nodes("input[type=password][required]")).toHaveLength(1);
    for (const code of [undefined, "", await wrongCode(), used]) {
      expect(await signIn(code)).toBe(REFUSED);
    }
    expect(await signIn(unused)).toBe("signed in");
    await signOut();
    expect(await signIn(unused)).toBe(REFUSED);
  });

  it("shows backup codes once, and takes each once", async () => {
    const { backupCodes } = await turnOn();
    expect(backupCodes).toHaveLength(5);
    expect(t.response.getHeader("cache-control")).toContain("no-store");
    await t.patch("/two-factor", { params: { otpAttempt: (await codes())[1] } });
    expect(await page.flash("alert")).toBe("Two-factor is already on.");
    await t.get("/two-factor");
    for (const code of backupCodes) expect(t.response.body).not.toContain(code);

    await signOut();
    expect(await signIn(backupCodes[0])).toBe("signed in");
    await signOut();
    expect(await signIn(backupCodes[0])).toBe(REFUSED);
    expect(await signIn(backupCodes[1])).toBe("signed in");
  });

  it("keeps the secret while two-factor is on, and turns off only with a code", async () => {
    const { unused, backupCodes } = await turnOn();
    const { otp_secret } = await account();
    await t.post("/two-factor");
    expect((await account()).otp_secret).toBe(otp_secret);

    await t.delete("/two-factor", { params: { otpAttempt: await wrongCode() } });
    expect(await page.flash("alert")).toContain("still on");
    expect((await account()).failed_attempts).toBe(2);

    await t.delete("/two-factor", { params: { otpAttempt: unused } });
    expect(await page.flash("notice")).toBe("Two-factor is off.");
    expect(await account()).toMatchObject({ otp_secret: null, failed_attempts: 0 });
    await signOut();
    expect(await signIn()).toBe("signed in");
    await signOut();
    expect(await signIn(backupCodes[0], "difference")).toBe(REFUSED);
  });

  it("shows the current code from the demo button, signed out too", async () => {
    await t.post("/demo/authenticator-code");
    expect(await page.flash("alert")).toBe("Sign in and set up two-factor first.");

    const { unused } = await turnOn();
    await t.post("/demo/authenticator-code");
    await signOut();
    await t.get("/two-factor");
    expect(page.texts(".demo button")).toEqual(["Show my code"]);
    await t.post("/demo/authenticator-code");
    expect(page.texts("main strong")).toContain("For this demo only.");
    expect(page.texts(".otp code")).toContain(unused);
    expect(await signIn(unused)).toBe("signed in");

    t = new ApplicationIntegrationTest("another browser");
    page = pageOf(t);
    await t.get("/two-factor");
    expect(page.nodes(".demo button")).toEqual([]);
  });

  it("does not sign in after a password reset", async () => {
    const { unused } = await turnOn();
    await signOut();
    await t.post("/two-factor-users/password", { params: { two_factor_user: { email: EMAIL } } });
    const link = new URL((await lastMessage()).links[0]);
    const reset_password_token = link.searchParams.get("reset_password_token");
    const password = "difference";
    const reset = { reset_password_token, password, passwordConfirmation: password };
    await t.put("/two-factor-users/password", { params: { two_factor_user: reset } });
    expect(await page.flash("notice")).toBe("Your password has been changed successfully.");
    await t.get("/two-factor");
    expect(page.accounts()).toEqual([]);
    expect(await signIn(undefined, password)).toBe(REFUSED);
    expect(await signIn(unused, password)).toBe("signed in");
  });

  it("locks the account after five wrong sign-ins, and a right code does not open it", async () => {
    const { unused } = await turnOn();
    await signOut();
    for (let i = 0; i < TwoFactorUser.maximumAttempts / 2; i++) await signIn(await wrongCode());
    expect((await lastMessage()).subject).toBe("Unlock instructions");
    expect(await signIn(unused)).toBe("Your account is locked.");
  });

  it("sends another unlock message without a security question or a captcha", async () => {
    await signUp();
    await (await account()).updateColumns({ locked_at: Time.now() });
    await clearMessages();
    await signOut();

    await t.post("/two-factor-users/unlock", { params: { two_factor_user: { email: EMAIL } } });
    expect(t.response.location).toBe("http://www.example.com/two-factor-users/sign-in");
    await t.get((await lastMessage()).links[0]);
    expect(await signIn()).toBe("signed in");
  });

  it("takes a right code of either kind on the last try, after a wrong turn-off too", async () => {
    const { unused, backupCodes } = await turnOn();
    for (const code of [unused, backupCodes[0]]) {
      await t.delete("/two-factor", { params: { otpAttempt: await wrongCode() } });
      await signOut();
      for (let i = 0; i < 3; i++) await signIn(await wrongCode());
      expect((await account()).failed_attempts).toBe(TwoFactorUser.maximumAttempts - 2);
      expect(await signIn(code)).toBe("signed in");
      expect((await account()).failed_attempts).toBe(0);
    }
  });

  it("locks the account after five wrong tries to turn two-factor off", async () => {
    await turnOn();
    for (let i = 0; i < TwoFactorUser.maximumAttempts / 2; i++) {
      await t.delete("/two-factor", { params: { otpAttempt: await wrongCode() } });
    }
    expect((await account()).isAccessLocked()).toBe(true);
    await t.get("/two-factor");
    expect(page.accounts()).toEqual([]);
  });

  it("does not turn two-factor off, or count a failure, before it is on", async () => {
    await signUp();
    await t.post("/two-factor");
    const { otp_secret } = await account();
    for (const code of [await wrongCode(), (await codes())[0]]) {
      await t.delete("/two-factor", { params: { otpAttempt: code } });
      expect(await page.flash("alert")).toBe("Two-factor is already off.");
    }
    expect(await account()).toMatchObject({ otp_secret, failed_attempts: 0 });
  });

  it("covers the gem's warnings, and encrypts the secret", async () => {
    await t.get("/two-factor");
    const warnings = page.texts(".warnings li").join();
    for (const warning of ["databaseAuthenticatable", "password reset", "magic link", "JSON"]) {
      expect(warnings).toContain(warning);
    }
    await turnOn();
    const user = await account();
    expect(user.isEncryptedAttribute("otp_secret")).toBe(true);
    expect(user.ciphertextFor("otp_secret")).not.toContain(user.otp_secret);
  });
});

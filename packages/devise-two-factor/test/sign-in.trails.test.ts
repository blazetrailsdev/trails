import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./test-helper.js";
import { Time } from "@blazetrails/date";
import { Devise } from "@blazetrails/devise-two-factor";
import { useTransactionalTests } from "./orm/active-record.js";
import {
  createUser,
  EMAIL,
  PASSWORD,
  setup,
  teardown,
  type SignInTest,
} from "./support/sign-in.js";
import { Admin } from "./trails-app/app/models/admin.js";
import { BypassUser } from "./trails-app/app/models/bypass-user.js";

const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const basic = { Authorization: `Basic ${btoa(`${EMAIL}:${PASSWORD}`)}` };

describe("signing in with a one-time code", () => {
  useTransactionalTests();

  let t: SignInTest;
  let admin: Admin;

  beforeEach(async ({ task }) => {
    t = await setup(task.name);
    admin = await createUser<Admin>("Admin");
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    Devise.paranoid = false;
    await teardown(t);
  });

  it("the right password with a valid code signs in", async () => {
    expect(await t.signIn("admin", { otpAttempt: admin.currentOtp() })).toBe(true);
    await admin.reload();
    expect(admin.consumed_timestep).toBeGreaterThan(0);
  });

  it("no code is refused", async () => {
    expect(await t.signIn("admin", {})).toBe(false);
  });

  it("an empty code is refused", async () => {
    expect(await t.signIn("admin", { otpAttempt: "" })).toBe(false);
  });

  it("a blank code is refused", async () => {
    expect(await t.signIn("admin", { otpAttempt: "   " })).toBe(false);
  });

  it("a wrong code is refused", async () => {
    const now = Time.now();
    vi.spyOn(Time, "now").mockImplementation(() => now);
    const accepted = [-30, 0, 30].map((drift) => admin.otp().at(now.plus(drift)));
    let code = wrong(admin.currentOtp());
    while (accepted.includes(code)) code = wrong(code);
    expect(await t.signIn("admin", { otpAttempt: code })).toBe(false);
  });

  it("a used code is refused", async () => {
    const otpAttempt = admin.currentOtp();
    expect(await t.signIn("admin", { otpAttempt })).toBe(true);
    await t.resetBang();
    expect(await t.signIn("admin", { otpAttempt })).toBe(false);
  });

  it("a wrong password with a valid code is refused and uses up the code", async () => {
    const otpAttempt = admin.currentOtp();
    expect(await t.signIn("admin", { password: "wrong", otpAttempt })).toBe(false);
    expect(await t.signIn("admin", { otpAttempt })).toBe(false);
  });

  it("an expired code is refused", async () => {
    const otpAttempt = admin.otp().at(Time.now().minus(3600));
    expect(await t.signIn("admin", { otpAttempt })).toBe(false);
  });

  it("a code from beyond the allowed drift is refused", async () => {
    const otpAttempt = admin.otp().at(Time.now().plus(90));
    expect(await t.signIn("admin", { otpAttempt })).toBe(false);
  });

  it.each([
    ["an array", (code: string) => [code]],
    ["an object", (code: string) => ({ code })],
    ["a number", (code: string) => Number(code)],
  ])("%s in place of the code is refused", async (_, wrap) => {
    const otpAttempt = wrap(admin.currentOtp());
    await expect(t.signIn("admin", { otpAttempt }, { as: ":json" })).rejects.toThrow();
    expect(await t.isSignedIn("admin")).toBe(false);
  });

  it("a code posted as otp_attempt counts as no code", async () => {
    expect(await t.signIn("admin", { otp_attempt: admin.currentOtp() })).toBe(false);
  });

  it("a code that cannot be recorded as used is refused", async () => {
    vi.spyOn(Admin.prototype, "saveBang").mockRejectedValue(new Error("not saved"));
    await expect(t.signIn("admin", { otpAttempt: admin.currentOtp() })).rejects.toThrow(
      "not saved",
    );
    expect(await t.isSignedIn("admin")).toBe(false);
  });

  it("a user who does not need a code signs in with a password alone", async () => {
    await admin.updateBang({ otp_required_for_login: false });
    expect(await t.signIn("admin", {})).toBe(true);
  });

  it("a user who does not need a code is refused with a wrong password", async () => {
    await admin.updateBang({ otp_required_for_login: false });
    expect(await t.signIn("admin", { password: "wrong" })).toBe(false);
  });

  it("HTTP Basic without a code is refused for a user who needs one", async () => {
    expect(await t.isSignedIn("admin", basic)).toBe(false);
    await admin.updateBang({ otp_required_for_login: false });
    expect(await t.isSignedIn("admin", basic)).toBe(true);
  });

  it("failed codes lock the account, and a valid code does not open it", async () => {
    for (let i = 0; i < 4; i++) await t.signIn("admin", {});
    await admin.reload();
    expect(admin.failed_attempts).toBe(4);
    expect(admin.isAccessLocked()).toBe(true);
    expect(await t.signIn("admin", { otpAttempt: admin.currentOtp() })).toBe(false);
  });

  it("a valid code resets the failed attempts", async () => {
    await t.signIn("admin", {});
    expect(await t.signIn("admin", { otpAttempt: admin.currentOtp() })).toBe(true);
    await admin.reload();
    expect(admin.failed_attempts).toBe(0);
  });

  it("an unknown user is reported as not found", async () => {
    expect(await t.failureMessage("admin", { email: "nobody@example.com" })).toBe(
      ":not_found_in_database",
    );
  });

  it("paranoid mode reports an unknown user as invalid and hashes the password once more", async () => {
    const digest = vi.spyOn(Devise.Encryptor!, "digest");
    await t.failureMessage("admin", { email: "nobody@example.com" });
    const rendering = digest.mock.calls.length;
    digest.mockClear();

    Devise.paranoid = true;
    expect(await t.failureMessage("admin", { email: "nobody@example.com" })).toBe(":invalid");
    expect(digest.mock.calls.length - rendering).toBe(1);
  });

  it("listing databaseAuthenticatable too lets a password alone bypass the code", async () => {
    const user = await createUser<BypassUser>("BypassUser");
    expect(user.otp_required_for_login).toBe(true);
    expect(await t.signIn("bypass_user", {})).toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./test-helper.js";
import { Devise } from "@blazetrails/devise-two-factor";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { useTransactionalTests } from "./orm/active-record.js";
import { createUser, setup, teardown, type SignInTest } from "./support/sign-in.js";
import { User } from "./trails-app/app/models/user.js";
import { isPostgres } from "./trails-app/config/database.js";

const parseStored = (raw: string): unknown =>
  isPostgres ? raw.replace(/^\{|\}$/g, "").split(",") : JSON.parse(raw);

describe("signing in with a backup code", () => {
  useTransactionalTests();

  let t: SignInTest;
  let user: User;
  let codes: string[];

  beforeEach(async ({ task }) => {
    t = await setup(task.name);
    user = await createUser<User>("User");
    codes = user.generateOtpBackupCodesBang();
    await user.saveBang();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardown(t);
  });

  it("generating codes stores peppered hashes and does not save", async () => {
    const fresh = await createUser<User>("User", { email: "grace@example.com" });
    const plain = fresh.generateOtpBackupCodesBang();
    expect(plain).toHaveLength(3);
    expect(Devise.Encryptor!.compare(User as never, fresh.otp_backup_codes![0], plain[0])).toBe(
      true,
    );
    expect(
      Devise.Encryptor!.compare(
        { pepper: null, stretches: 1 },
        fresh.otp_backup_codes![0],
        plain[0],
      ),
    ).toBe(false);
    await fresh.reload();
    expect(fresh.otp_backup_codes ?? []).toEqual([]);
  });

  it("codes are stored in the form the database supports", async () => {
    const raw = await (
      await User.leaseConnection()
    ).selectValue("SELECT otp_backup_codes FROM users");
    expect(parseStored(String(raw))).toEqual(user.otp_backup_codes);
  });

  it("a valid code signs in once and the others still work", async () => {
    expect(await t.signIn("user", { otpAttempt: codes[1] })).toBe(true);
    await t.resetBang();
    expect(await t.signIn("user", { otpAttempt: codes[1] })).toBe(false);
    await user.reload();
    expect(user.otp_backup_codes).toHaveLength(2);
    expect(await t.signIn("user", { otpAttempt: codes[0] })).toBe(true);
  });

  it("a wrong password with a valid code is refused and uses up the code", async () => {
    expect(await t.signIn("user", { password: "wrong", otpAttempt: codes[0] })).toBe(false);
    expect(await t.signIn("user", { otpAttempt: codes[0] })).toBe(false);
  });

  it.each([
    ["no code", {}],
    ["an empty code", { otpAttempt: "" }],
    ["a wrong code", { otpAttempt: "0".repeat(32) }],
  ])("%s is refused", async (_, params) => {
    expect(await t.signIn("user", params)).toBe(false);
  });

  it("an array holding a valid code is refused", async () => {
    await expect(t.signIn("user", { otpAttempt: [codes[0]] })).rejects.toThrow();
    expect(await t.isSignedIn("user")).toBe(false);
    await user.reload();
    expect(user.otp_backup_codes).toHaveLength(3);
  });

  it("a code that cannot be recorded as used is refused", async () => {
    vi.spyOn(User.prototype, "saveBang").mockRejectedValue(new Error("not saved"));
    await expect(t.signIn("user", { otpAttempt: codes[0] })).rejects.toThrow("not saved");
    expect(await t.isSignedIn("user")).toBe(false);
  });

  it("every equal element is removed", async () => {
    const [first, second] = user.otp_backup_codes!;
    user.otp_backup_codes = [first, second, first];
    expect(await user.invalidateOtpBackupCodeBang(codes[0])).toBe(true);
    await user.reload();
    expect(user.otp_backup_codes).toEqual([second]);
  });

  it("a column that is not an array raises", async () => {
    vi.spyOn(user, "otp_backup_codes", "get").mockReturnValue("codes" as never);
    await expect(user.invalidateOtpBackupCodeBang(codes[0])).rejects.toThrow(TypeError);
  });

  it("a TOTP code signs in after the backup-code strategy has failed", async () => {
    expect(await t.signIn("user", { otpAttempt: user.currentOtp() })).toBe(true);
    await user.reload();
    expect(user.failed_attempts).toBe(0);
  });

  it("a failed sign-in counts as two attempts", async () => {
    await t.signIn("user", {});
    await user.reload();
    expect(user.failed_attempts).toBe(2);
  });

  it("a user one failure short of the limit is locked out by a valid TOTP code", async () => {
    await user.updateBang({ failed_attempts: 3 });
    expect(await t.signIn("user", { otpAttempt: user.currentOtp() })).toBe(false);
    await user.reload();
    expect(user.isAccessLocked()).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { Time } from "@blazetrails/date";
import { Devise } from "@blazetrails/devise";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

describe("TestParanoidVerification", () => {
  useDatabaseCleaner();

  it("need to paranoid verify if code present", async () => {
    const user = new User();
    await user.generateParanoidCode();
    expect(user.isNeedParanoidVerification()).toBeTruthy();
  });

  it("no need to paranoid verify if no code", async () => {
    const user = new User();
    expect(user.isNeedParanoidVerification()).toBeFalsy();
  });

  it("generate code", async () => {
    const user = new User();
    await user.generateParanoidCode();
    expect(user.paranoid_verification_attempt).toEqual(0);
    await user.verifyCode("wrong");
    expect(user.paranoid_verification_attempt).toEqual(1);
    await user.generateParanoidCode();
    expect(user.paranoid_verification_attempt).toEqual(0);
  });

  it("generate code must reset attempt counter", async () => {
    const user = new User();
    await user.generateParanoidCode();
    expect(typeof user.paranoid_verification_code).toEqual("string");
    expect(user.paranoid_verification_code!.length).toEqual(5);
  });

  it("when code match upon verify code, should mark record that it's no loger needed to verify", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });

    expect(user.isNeedParanoidVerification()).toBeTruthy();
    await user.verifyCode("abcde");
    expect(user.isNeedParanoidVerification()).toBeFalsy();
  });

  it("when code match upon verify code, should no longer need verification", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });

    expect(user.isNeedParanoidVerification()).toBeTruthy();
    await user.verifyCode("abcde");
    expect(user.isNeedParanoidVerification()).toBeFalsy();
  });

  it("when code match upon verification code, should set when verification was accepted", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });
    await user.verifyCode("abcde");
    expect(Math.abs(4 - Time.now().toI())).toBeLessThanOrEqual(user.paranoid_verified_at!.toI());
  });

  it("when code not match upon verify code, should still need verification", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });
    await user.verifyCode("wrong");
    expect(user.isNeedParanoidVerification()).toBeTruthy();
  });

  it("when code not match upon verification code, should not set paranoid_verified_at", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });
    await user.verifyCode("wrong");
    expect(user.paranoid_verified_at).toBeNil();
  });

  it("when code not match upon verification code too many attempts should generate new code", async () => {
    const originalRegenerate = Devise.paranoidCodeRegenerateAfterAttempt;
    Devise.paranoidCodeRegenerateAfterAttempt = 2;

    const user = await User.create({ paranoid_verification_code: "abcde" });
    await user.verifyCode("wrong");
    expect(user.paranoid_verification_code).toEqual("abcde");
    await user.verifyCode("wrong-again");
    expect(user.paranoid_verification_code).not.toEqual("abcde");

    Devise.paranoidCodeRegenerateAfterAttempt = originalRegenerate;
  });

  it("upon generating new code due to too many attempts reset attempt counter", async () => {
    const originalRegenerate = Devise.paranoidCodeRegenerateAfterAttempt;
    Devise.paranoidCodeRegenerateAfterAttempt = 3;

    const user = await User.create({ paranoid_verification_code: "abcde" });
    await user.verifyCode("wrong");
    expect(user.paranoid_verification_attempt).toEqual(1);
    await user.verifyCode("wrong-again");
    expect(user.paranoid_verification_attempt).toEqual(2);
    await user.verifyCode("WRONG!");
    expect(user.paranoid_verification_attempt).toEqual(0);

    Devise.paranoidCodeRegenerateAfterAttempt = originalRegenerate;
  });

  it("by default paranoid code regenerate should have 10 attempts", async () => {
    const user = new User({ paranoid_verification_code: "abcde" });
    expect(user.paranoidAttemptsRemaining()).toEqual(10);
  });

  it("paranoid_attempts_remaining should re-callculate how many attemps remains after each wrong attempt", async () => {
    const originalRegenerate = Devise.paranoidCodeRegenerateAfterAttempt;
    Devise.paranoidCodeRegenerateAfterAttempt = 2;

    const user = await User.create({ paranoid_verification_code: "abcde" });
    expect(user.paranoidAttemptsRemaining()).toEqual(2);

    await user.verifyCode("WRONG!");
    expect(user.paranoidAttemptsRemaining()).toEqual(1);

    Devise.paranoidCodeRegenerateAfterAttempt = originalRegenerate;
  });

  it("when code not match upon verification code too many times, reset paranoid_attempts_remaining", async () => {
    const originalRegenerate = Devise.paranoidCodeRegenerateAfterAttempt;
    Devise.paranoidCodeRegenerateAfterAttempt = 1;

    const user = await User.create({ paranoid_verification_code: "abcde" });
    await user.verifyCode("wrong");
    expect(user.paranoidAttemptsRemaining()).toEqual(Devise.paranoidCodeRegenerateAfterAttempt);

    Devise.paranoidCodeRegenerateAfterAttempt = originalRegenerate;
  });
});

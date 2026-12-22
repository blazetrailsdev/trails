import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { days, isPresent, months, zone, type TimeZone } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

describe("TestPasswordArchivable", () => {
  useDatabaseCleaner();

  const attributes = {
    email: "bob@microsoft.com",
    password: "Password1",
    passwordConfirmation: "Password1",
  };

  beforeEach(() => {
    Devise.expirePasswordAfter = months(2);
  });

  afterEach(() => {
    Devise.expirePasswordAfter = days(90);
  });

  it("does nothing if disabled", async () => {
    Devise.expirePasswordAfter = false;
    const user = await User.create(attributes);
    expect(user.isNeedChangePassword()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
    await user.needChangePasswordBang();
    expect(user.isNeedChangePassword()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
  });

  it("password change can be requested", async () => {
    Devise.expirePasswordAfter = true;
    const user = await User.create(attributes);
    expect(user.isNeedChangePassword()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
    expect(user.isPasswordChangeRequested()).toBeFalsy();
    await user.needChangePasswordBang();
    expect(user.isNeedChangePassword()).toBeTruthy();
    expect(user.isPasswordExpired()).toBeFalsy();
    expect(user.isPasswordChangeRequested()).toBeTruthy();
  });

  it("password expires", async () => {
    const user = await User.create(attributes);
    expect(user.isNeedChangePassword()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
    expect(user.isPasswordTooOld()).toBeFalsy();
    await user.update({ password_changed_at: (zone() as TimeZone).now().ago(months(3)) });
    expect(user.isPasswordTooOld()).toBeTruthy();
    expect(user.isNeedChangePassword()).toBeTruthy();
    expect(user.isPasswordExpired()).toBeTruthy();
    expect(user.isPasswordChangeRequested()).toBeFalsy();
  });

  it("saving a record records the time the password was changed", async () => {
    const user = new User(attributes);
    expect(user.password_changed_at).toBeNil();
    expect(user.isPasswordChangeRequested()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
    await user.save();
    expect(isPresent(user.password_changed_at)).toBeTruthy();
    expect(user.isPasswordChangeRequested()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
  });

  it("updating a record updates the time the password was changed if the password is changed", async () => {
    const user = await User.create(attributes);
    await user.update({ password_changed_at: (zone() as TimeZone).now().ago(months(3)) });
    const originalPasswordChangedAt = user.password_changed_at!;
    await user.expirePasswordBang();
    expect(user.isPasswordChangeRequested()).toBeTruthy();
    user.password = "NewPassword1";
    user.passwordConfirmation = "NewPassword1";
    await user.save();
    expect(user.password_changed_at! > originalPasswordChangedAt).toBeTruthy();
    expect(user.isPasswordChangeRequested()).toBeFalsy();
  });

  it("updating a record does not updates the time the password was changed if the password was not changed", async () => {
    const user = await User.create(attributes);
    await user.expirePasswordBang();
    expect(user.isPasswordChangeRequested()).toBeTruthy();
    await user.save();
    expect(Object.hasOwn(user.previousChanges, "password_changed_at")).toBeFalsy();
    expect(user.isPasswordChangeRequested()).toBeTruthy();
  });

  it("override expire after at runtime", async () => {
    const user = await User.create(attributes);
    Object.defineProperty(user, "expirePasswordAfter", { get: () => months(4) });
    user.password_changed_at = (zone() as TimeZone).now().ago(months(3));
    expect(user.isNeedChangePassword()).toBeFalsy();
    expect(user.isPasswordExpired()).toBeFalsy();
    user.password_changed_at = (zone() as TimeZone).now().ago(months(5));
    expect(user.isNeedChangePassword()).toBeTruthy();
    expect(user.isPasswordExpired()).toBeTruthy();
  });
});

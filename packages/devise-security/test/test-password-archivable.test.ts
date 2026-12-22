import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Base } from "@blazetrails/activerecord";
import { Deprecation } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { constGet } from "@blazetrails/ruby-compat/variable";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { ORMInvalidRecordException, useDatabaseCleaner } from "./orm/active-record.js";
import { Widget } from "./dummy/app/models/widget.js";

describe("TestPasswordArchivable", () => {
  useDatabaseCleaner();

  const attributes = {
    email: "bob@microsoft.com",
    password: "Password1",
    passwordConfirmation: "Password1",
  };
  const OldPassword = () => constGet(Object, "OldPassword") as typeof Base;

  beforeEach(() => {
    Devise.passwordArchivingCount = 2;
  });

  afterEach(() => {
    Devise.passwordArchivingCount = 1;
  });

  function setPassword(user: User, password: string): Promise<unknown> {
    user.password = password;
    user.passwordConfirmation = password;
    return user.saveBang();
  }

  it("cannot use same password", async () => {
    const user = await User.create(attributes);
    await expect(setPassword(user, "Password1")).rejects.toThrow(ORMInvalidRecordException);
  });

  it("indirectly saving associated user does not cause deprecation warning", async () => {
    const deprecation = Deprecation._instance();
    const oldBehavior = deprecation.behavior;
    deprecation.behavior = "raise";
    const user = new User(attributes);
    const widget = new Widget({ user });
    await widget.save();
    deprecation.behavior = oldBehavior;
  });

  it("does not save an OldPassword if user password was originally nil", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: null,
      passwordConfirmation: null,
    });
    await setPassword(user, "Password1");
    expect(await OldPassword().count()).toEqual(0);
  });

  it("cannot reuse archived passwords", async () => {
    expect(Devise.passwordArchivingCount).toEqual(2);

    const user = await User.createBang(attributes);
    expect(await OldPassword().count()).toEqual(0);
    await setPassword(user, "Password2");
    expect(await OldPassword().count()).toEqual(1);

    await expect(setPassword(user, "Password1")).rejects.toThrow(ORMInvalidRecordException);
    await setPassword(user, "Password3");
    expect(await OldPassword().count()).toEqual(2);

    expect(await setPassword(user, "Password4")).toBeTruthy();

    expect(await setPassword(user, "Password1")).toBeTruthy();
    expect(await setPassword(user, "Password2")).toBeTruthy();
  });

  it("the option should be dynamic during runtime", async () => {
    const archiveCount = User.prototype.archiveCount;
    Object.defineProperty(User.prototype, "archiveCount", {
      value: () => 1,
      configurable: true,
      writable: true,
    });

    const user = await User.create(attributes);

    expect(await setPassword(user, "Password2")).toBeTruthy();

    await expect(setPassword(user, "Password2")).rejects.toThrow(ORMInvalidRecordException);

    await expect(setPassword(user, "Password1")).rejects.toThrow(ORMInvalidRecordException);

    User.prototype.archiveCount = archiveCount;
  });

  it("default sort orders do not affect archiving", async () => {
    OldPassword().defaultScope(function () {
      return this.order({ created_at: "asc" });
    });

    expect(Devise.passwordArchivingCount).toEqual(2);

    const user = await User.createBang(attributes);
    expect(await OldPassword().count()).toEqual(0);
    await setPassword(user, "Password2");
    expect(await OldPassword().count()).toEqual(1);

    await expect(setPassword(user, "Password1")).rejects.toThrow(ORMInvalidRecordException);
    await setPassword(user, "Password3");
    expect(await OldPassword().count()).toEqual(2);

    expect(await setPassword(user, "Password4")).toBeTruthy();

    expect(await setPassword(user, "Password1")).toBeTruthy();
    expect(await setPassword(user, "Password2")).toBeTruthy();
  });
});

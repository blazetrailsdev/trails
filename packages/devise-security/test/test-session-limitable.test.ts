import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { Devise } from "@blazetrails/devise";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

describe("TestSessionLimitable", () => {
  useDatabaseCleaner();

  class ModifiedUser extends User {
    override isSkipSessionLimitable(): boolean {
      return true;
    }
  }

  it("check is not skipped by default", () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "password1",
      passwordConfirmation: "password1",
    });
    expect(user.isSkipSessionLimitable()).toBeFalsy();
  });

  it("default check can be overridden by record instance", () => {
    const modifiedUser = new ModifiedUser({
      email: "bob2@microsoft.com",
      password: "password1",
      passwordConfirmation: "password1",
    });
    expect(modifiedUser.isSkipSessionLimitable()).toBeTruthy();
  });

  class SessionLimitableUser extends User {
    static {
      this.devise("sessionLimitable");
    }
  }

  it("includes Devise::Models::Compatibility", () => {
    expect(rbObjIsKindOf(new SessionLimitableUser(), Devise.Models!.Compatibility!)).toBeTruthy();
  });

  it("#update_unique_session_id!(value) updates valid record", async () => {
    const user = await User.createBang({
      password: "passWord1",
      passwordConfirmation: "passWord1",
      email: "bob@microsoft.com",
    });
    expect(user.isPersisted()).toBeTruthy();
    expect(user.unique_session_id).toBeNil();
    await user.updateUniqueSessionIdBang("unique_value");
    await user.reload();
    expect(user.unique_session_id).toEqual("unique_value");
  });

  it("#update_unique_session_id!(value) updates invalid record atomically", async () => {
    const user = await User.createBang({
      password: "passWord1",
      passwordConfirmation: "passWord1",
      email: "bob@microsoft.com",
    });
    expect(user.isPersisted()).toBeTruthy();
    user.email = "";
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.unique_session_id).toBeNil();
    await user.updateUniqueSessionIdBang("unique_value");
    await user.reload();
    expect(user.email).toEqual("bob@microsoft.com");
    expect(user.unique_session_id).toEqual("unique_value");
  });

  it("#update_unique_session_id!(value) raises an exception on an unpersisted record", async () => {
    const user = await User.create();
    expect(user.isPersisted()).toBeFalsy();
    await expect(async () => user.updateUniqueSessionIdBang("unique_value")).rejects.toThrow(
      Devise.Models!.Compatibility!.NotPersistedError,
    );
  });
});

import "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { days, months, weeks } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser, swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

type WithToken = User & { remember_token: string | null };

function attrAccessor(user: User, name: string): void {
  let value: unknown = null;
  Object.defineProperty(user, name, {
    get: () => value,
    set: (v: unknown) => {
      value = v;
    },
    configurable: true,
  });
}

function hasDate(value: unknown): { toDate(): unknown } {
  return value as { toDate(): unknown };
}

describe("RememberableTest", () => {
  useDeviseSchema();

  const resourceClass = User;
  const createResource = () => createUser();

  it("remember_me should not generate a new token if using salt", async () => {
    const user = await createUser();
    const isValid = vi.spyOn(user, "isValid");
    await user.rememberMeBang();
    expect(isValid).not.toHaveBeenCalled();
    expect(user.remember_created_at).toBeTruthy();
  });

  it("remember_me should not generate a new token if valid token exists", async () => {
    const user = (await createUser()) as WithToken;
    attrAccessor(user, "remember_token");
    const findFirst = vi.spyOn(User.toAdapter(), "findFirst").mockResolvedValue(null);
    try {
      await user.rememberMeBang();
      const existingToken = user.remember_token;

      await user.rememberMeBang();
      expect(user.remember_token).toEqual(existingToken);
      expect(findFirst).toHaveBeenCalledOnce();
    } finally {
      findFirst.mockRestore();
    }
  });

  it("forget_me should not clear remember token if using salt", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    const isValid = vi.spyOn(user, "isValid");
    await user.forgetMeBang();
    expect(isValid).not.toHaveBeenCalled();
  });

  it("can generate remember token", async () => {
    const user = (await createUser()) as WithToken;
    attrAccessor(user, "remember_token");
    const findFirst = vi.spyOn(User.toAdapter(), "findFirst").mockResolvedValue(null);
    try {
      await user.rememberMeBang();
      expect(findFirst).toHaveBeenCalledOnce();
      expect(user.remember_token).toBeTruthy();
    } finally {
      findFirst.mockRestore();
    }
  });

  it("serialize into cookie", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    const [id, token, date] = User.serializeIntoCookie(user);
    expect(user.toKey()).toEqual(id);
    expect(user.authenticatableSalt()).toEqual(token);
    expect(typeof date === "string").toBeTruthy();
  });

  it("serialize from cookie", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(
      await User.serializeFromCookie(user.toKey(), user.authenticatableSalt(), Time.now().utc()),
    ).toEqualRuby(user);
  });

  it("serialize from cookie should accept a String with the datetime seconds and microseconds", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(
      await User.serializeFromCookie(
        user.toKey(),
        user.authenticatableSalt(),
        JSON.stringify(Time.now().utc().toF()),
      ),
    ).toEqualRuby(user);
  });

  it("serialize from cookie should return nil with invalid datetime", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(
      await User.serializeFromCookie(user.toKey(), user.authenticatableSalt(), "2013"),
    ).toBeNull();
  });

  it("serialize from cookie should return nil if no resource is found", async () => {
    expect(await resourceClass.serializeFromCookie([0], "123", Time.now().utc())).toBeNull();
  });

  it("serialize from cookie should return nil if no timestamp", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(await User.serializeFromCookie(user.toKey(), user.authenticatableSalt())).toBeNull();
  });

  it("serialize from cookie should return nil if timestamp is earlier than token creation", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(
      await User.serializeFromCookie(user.toKey(), user.authenticatableSalt(), days(1).ago()),
    ).toBeNull();
  });

  it("serialize from cookie should return nil if timestamp is older than remember_for", async () => {
    const user = await createUser();
    user.remember_created_at = months(1).ago() as Time;
    await user.rememberMeBang();
    expect(
      await User.serializeFromCookie(user.toKey(), user.authenticatableSalt(), weeks(3).ago()),
    ).toBeNull();
  });

  it("serialize from cookie me return nil if is a valid resource with invalid token", async () => {
    const user = await createUser();
    await user.rememberMeBang();
    expect(await User.serializeFromCookie(user.toKey(), "123", Time.now().utc())).toBeNull();
  });

  it("raises a RuntimeError if the user does not implements a rememberable value", () => {
    const user = new User();
    expect(() => user.rememberableValue()).toThrow(RuntimeError);

    const userWithRememberToken = new User();
    Object.defineProperty(userWithRememberToken, "remember_token", { get: () => "123-token" });
    expect(userWithRememberToken.rememberableValue()).toEqual("123-token");

    const userWithSalt = new User();
    userWithSalt.authenticatableSalt = () => "123-salt";
    expect(userWithSalt.rememberableValue()).toEqual("123-salt");
  });

  it("raises a RuntimeError if authenticatable_salt is nil or empty", () => {
    let user = new User();
    user.authenticatableSalt = () => null;
    expect(() => {
      user.rememberableValue();
    }).toThrow(RuntimeError);

    user = new User();
    user.authenticatableSalt = () => "";
    expect(() => {
      user.rememberableValue();
    }).toThrow(RuntimeError);
  });

  it("should respond to remember_me attribute", () => {
    expect(new resourceClass()).toRespondTo("rememberMe");
    expect(new resourceClass()).toRespondTo("rememberMe=");
  });

  it("forget_me should clear remember_created_at if expire_all_remember_me_on_sign_out is true", async () => {
    await swap(Devise, { expireAllRememberMeOnSignOut: true }, async () => {
      const resource = await createResource();
      await resource.rememberMeBang();
      expect(resource.remember_created_at).not.toBeNull();

      await resource.forgetMeBang();
      expect(resource.remember_created_at).toBeNull();
    });
  });

  it("forget_me should not clear remember_created_at if expire_all_remember_me_on_sign_out is false", async () => {
    await swap(Devise, { expireAllRememberMeOnSignOut: false }, async () => {
      const resource = await createResource();
      await resource.rememberMeBang();

      expect(resource.remember_created_at).not.toBeNull();

      await resource.forgetMeBang();
      expect(resource.remember_created_at).not.toBeNull();
    });
  });

  it("forget_me should not try to update resource if it has been destroyed", async () => {
    const resource = await createResource();
    const rememberCreatedAt = vi.spyOn(resource, "remember_created_at", "get");
    const save = vi.spyOn(resource, "save");

    await resource.destroy();
    await resource.forgetMeBang();
    expect(rememberCreatedAt).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("remember expires at uses remember for configuration", async () => {
    await swap(Devise, { rememberFor: days(3) }, async () => {
      const resource = await createResource();
      await resource.rememberMeBang();
      expect(hasDate(resource.rememberExpiresAt()).toDate()).toEqualRuby(
        hasDate(days(3).fromNow()).toDate(),
      );

      Devise.rememberFor = days(5);
      expect(hasDate(resource.rememberExpiresAt()).toDate()).toEqualRuby(
        hasDate(days(5).fromNow()).toDate(),
      );
    });
  });

  it("should have the required_fields array", () => {
    expect(Devise.Models!.Rememberable!.requiredFields(User)).toEqual(["remember_created_at"]);
  });
});

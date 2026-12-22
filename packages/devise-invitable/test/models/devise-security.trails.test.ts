import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { Time } from "@blazetrails/date";
import "@blazetrails/devise-security/models/expirable";
import { DatabaseAuthenticatablePatch } from "@blazetrails/devise-security/models/database-authenticatable-patch";
import { PasswordArchivable } from "@blazetrails/devise-security/models/password-archivable";
import { SecureValidatable } from "@blazetrails/devise-security/models/secure-validatable";
import { extend } from "@blazetrails/ruby-compat/include";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTransactionalTests } from "../orm/active-record.js";
import { User } from "../trails-app/app/models/user.js";

class LaterDeviseUser extends User {
  static override tableName = "users";
  static {
    this.devise("confirmable", "lockable");
  }
}

class ExpirableUser extends User {
  static override tableName = "users";
  static {
    this.devise("expirable");
  }
}

async function createUser(): Promise<User> {
  const user = await User.createBang({
    email: "invitable@example.com",
    password: "123456789",
    passwordConfirmation: "123456789",
  });
  await user.confirm();
  return user;
}

describe("Invitable with devise-security", () => {
  useTransactionalTests();

  afterEach(() => {
    User.createResourceOnInvitation = true;
  });

  it("rejects a wrong current password in update_with_password", async () => {
    const user = await createUser();
    extend(user, DatabaseAuthenticatablePatch);
    const { updateWithPassword } = user as unknown as DatabaseAuthenticatablePatch;

    expect(
      await updateWithPassword.call(user as never, {
        currentPassword: "wrong",
        password: "987654321",
        passwordConfirmation: "987654321",
      }),
    ).toBe(false);
    expect(user.errors.fullMessages).toEqual(["Current password is invalid"]);
    expect(await ((await User.find(user.id)) as User).isValidPassword("123456789")).toBe(true);
  });

  it("only rejects a new password equal to the current one", async () => {
    const user = await createUser();
    const { currentEqualPasswordValidation } = SecureValidatable.prototype;

    user.password = "987654321";
    await currentEqualPasswordValidation.call(user as never);
    expect(user.errors.isEmpty()).toBe(true);

    user.password = "123456789";
    await currentEqualPasswordValidation.call(user as never);
    expect(user.errors.isEmpty()).toBe(false);
  });

  it("only finds an archived password in the archive", async () => {
    const user = await createUser();
    const pluck = vi.fn(async () => []);
    const relation = { reorder: () => relation, limit: () => relation, pluck };
    Object.defineProperty(user, "oldPasswords", { value: relation });
    Object.defineProperty(user, "maxOldPasswords", { value: () => 1 });
    const { isPasswordArchiveIncluded } = PasswordArchivable.prototype;

    user.password = "987654321";
    expect(await isPasswordArchiveIncluded.call(user as never)).toBe(false);

    user.password = "123456789";
    expect(await isPasswordArchiveIncluded.call(user as never)).toBe(true);
  });

  it.each([
    ["confirmable and lockable", LaterDeviseUser],
    ["expirable", ExpirableUser],
  ])("keeps a pending placeholder inactive below %s", async (_name, klass) => {
    const user = await User.inviteBang({ email: "placeholder@example.com" });
    await user.updateBang({ confirmed_at: Time.now().utc() });
    const pending = (await klass.find(user.id)) as User;

    expect(await pending.isInvitationPending()).toBeTruthy();
    expect(await pending.isActiveForAuthentication()).toBe(false);
  });
});

import "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { days, hours } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { assertEmailSent, assertPresent } from "../support/assertions.js";
import { createUser, createUserWithoutEmail, newUser, swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

interface TokenGenerator {
  digest(klass: unknown, column: string, value: unknown): string | false;
}

describe("RecoverableTest", () => {
  useDeviseSchema();

  it("should not generate reset password token after creating a record", () => {
    expect(newUser().reset_password_token).toBeNull();
  });

  it("should never generate the same reset password token for different users", async () => {
    const resetPasswordTokens: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const user = await createUser();
      await user.sendResetPasswordInstructions();
      const token = user.reset_password_token;
      expect(resetPasswordTokens).not.toContainEqual(token);
      resetPasswordTokens.push(token);
    }
  });

  it("should reset password and password confirmation from params", async () => {
    const user = await createUser();
    await user.resetPassword("123456789", "987654321");
    expect(user.password).toEqual("123456789");
    expect(user.passwordConfirmation).toEqual("987654321");
  });

  it("should reset password and save the record", async () => {
    expect(await (await createUser()).resetPassword("123456789", "123456789")).toBeTruthy();
  });

  it("should clear reset password token while resetting the password", async () => {
    const user = await createUser();
    expect(user.reset_password_token).toBeNull();

    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);
    expect(await user.resetPassword("123456789", "123456789")).toBeTruthy();
    expect(user.reset_password_token).toBeNull();
  });

  it("should not clear reset password token for new user", async () => {
    const user = newUser();
    expect(user.reset_password_token).toBeNull();

    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);

    await user.save();
    assertPresent(user.reset_password_token);
  });

  it("should clear reset password token if changing password", async () => {
    const user = await createUser();
    expect(user.reset_password_token).toBeNull();

    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);
    user.password = "123456678";
    user.passwordConfirmation = "123456678";
    await user.saveBang();
    expect(user.reset_password_token).toBeNull();
  });

  it("should clear reset password token if changing email", async () => {
    const user = await createUser();
    expect(user.reset_password_token).toBeNull();

    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);
    user.email = "another@example.com";
    await user.saveBang();
    expect(user.reset_password_token).toBeNull();
  });

  it("should clear reset password successfully even if there is no email", async () => {
    const user = await createUserWithoutEmail();
    expect(user.reset_password_token).toBeNull();

    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);
    user.password = "123456678";
    user.passwordConfirmation = "123456678";
    await user.saveBang();
    expect(user.reset_password_token).toBeNull();
  });

  it("should not clear reset password token if record is invalid", async () => {
    const user = await createUser();
    await user.sendResetPasswordInstructions();
    assertPresent(user.reset_password_token);
    expect(await user.resetPassword("123456789", "987654321")).toBeFalsy();
    assertPresent(user.reset_password_token);
  });

  it("should not reset password with invalid data", async () => {
    const user = await createUser();
    vi.spyOn(user, "isValid").mockResolvedValue(false);
    expect(await user.resetPassword("123456789", "987654321")).toBeFalsy();
  });

  it("should reset reset password token and send instructions by email", async () => {
    const user = await createUser();
    await assertEmailSent(async () => {
      const token = user.reset_password_token;
      await user.sendResetPasswordInstructions();
      expect(user.reset_password_token).not.toEqual(token);
    });
  });

  it("should find a user to send instructions by email", async () => {
    const user = await createUser();
    const resetPasswordUser = await User.sendResetPasswordInstructions({ email: user.email });
    expect(resetPasswordUser).toEqualRuby(user);
  });

  it("should return a new record with errors if user was not found by e-mail", async () => {
    const resetPasswordUser = await User.sendResetPasswordInstructions({
      email: "invalid@example.com",
    });
    expect(resetPasswordUser.isPersisted()).toBeFalsy();
    expect(resetPasswordUser.errors.get("email").join("")).toEqual("not found");
  });

  it("should find a user to send instructions by authentication_keys", async () => {
    await swap(Devise, { authenticationKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const resetPasswordUser = await User.sendResetPasswordInstructions({
        email: user.email,
        username: user.username,
      });
      expect(resetPasswordUser).toEqualRuby(user);
    });
  });

  it("should require all reset_password_keys", async () => {
    await swap(Devise, { resetPasswordKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const resetPasswordUser = await User.sendResetPasswordInstructions({ email: user.email });
      expect(resetPasswordUser.isPersisted()).toBeFalsy();
      expect(resetPasswordUser.errors.added("username", ":blank")).toBeTruthy();
    });
  });

  it("should reset reset_password_token before send the reset instructions email", async () => {
    const user = await createUser();
    const token = user.reset_password_token;
    await User.sendResetPasswordInstructions({ email: user.email });
    expect((await user.reload()).reset_password_token).not.toEqual(token);
  });

  it("should send email instructions to the user reset their password", async () => {
    const user = await createUser();
    await assertEmailSent(async () => {
      await User.sendResetPasswordInstructions({ email: user.email });
    });
  });

  it("should find a user to reset their password based on the raw token", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();

    const resetPasswordUser = await User.resetPasswordByToken({ reset_password_token: raw });
    expect(resetPasswordUser).toEqualRuby(user);
  });

  it("should return a new record with errors if no reset_password_token is found", async () => {
    const resetPasswordUser = await User.resetPasswordByToken({
      reset_password_token: "invalid_token",
    });
    expect(resetPasswordUser.isPersisted()).toBeFalsy();
    expect(resetPasswordUser.errors.get("reset_password_token").join("")).toEqual("is invalid");
  });

  it("should return a new record with errors if reset_password_token is blank", async () => {
    const resetPasswordUser = await User.resetPasswordByToken({ reset_password_token: "" });
    expect(resetPasswordUser.isPersisted()).toBeFalsy();
    expect(resetPasswordUser.errors.added("reset_password_token", ":blank")).toBeTruthy();
  });

  it("should return a new record with errors if password is blank", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();

    const resetPasswordUser = await User.resetPasswordByToken({
      reset_password_token: raw,
      password: "",
    });
    expect(resetPasswordUser.errors.isEmpty()).toBeFalsy();
    expect(resetPasswordUser.errors.added("password", ":blank")).toBeTruthy();
    expect(resetPasswordUser.reset_password_token).toEqual(raw);
  });

  it("should return a new record with errors if password is not provided", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();

    const resetPasswordUser = await User.resetPasswordByToken({ reset_password_token: raw });
    expect(resetPasswordUser.errors.isEmpty()).toBeFalsy();
    expect(resetPasswordUser.errors.added("password", ":blank")).toBeTruthy();
    expect(resetPasswordUser.reset_password_token).toEqual(raw);
  });

  it("should reset successfully user password given the new password and confirmation", async () => {
    const user = await createUser();
    const oldPassword = user.password;
    const raw = await user.sendResetPasswordInstructions();

    const resetPasswordUser = await User.resetPasswordByToken({
      reset_password_token: raw,
      password: "new_password",
      passwordConfirmation: "new_password",
    });
    expect(resetPasswordUser.reset_password_token).toBeNull();

    await user.reload();
    expect(user.isValidPassword(oldPassword)).toBeFalsy();
    expect(user.isValidPassword("new_password")).toBeTruthy();
    expect(user.reset_password_token).toBeNull();
  });

  it("should not reset password after reset_password_within time", async () => {
    await swap(Devise, { resetPasswordWithin: hours(1) }, async () => {
      const user = await createUser();
      const raw = await user.sendResetPasswordInstructions();

      const oldPassword = user.password;
      user.reset_password_sent_at = days(2).ago() as Time;
      await user.saveBang();

      const resetPasswordUser = await User.resetPasswordByToken({
        reset_password_token: raw,
        password: "new_password",
        passwordConfirmation: "new_password",
      });
      await user.reload();

      expect(user.isValidPassword(oldPassword)).toBeTruthy();
      expect(user.isValidPassword("new_password")).toBeFalsy();
      expect(resetPasswordUser.errors.get("reset_password_token").join("")).toEqual(
        "has expired, please request a new one",
      );
    });
  });

  it("required_fields should contain the fields that Devise uses", () => {
    expect(Devise.Models!.Recoverable!.requiredFields(User)).toEqual([
      "reset_password_sent_at",
      "reset_password_token",
    ]);
  });

  it("should return a user based on the raw token", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();

    expect(await User.withResetPasswordToken(raw)).toEqualRuby(user);
  });

  it("should return the same reset password token as generated", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();
    expect(
      (Devise.tokenGenerator as TokenGenerator).digest(
        class RecoverableTest {},
        "reset_password_token",
        raw,
      ),
    ).toEqual(user.reset_password_token);
  });

  it("should return nil if a user based on the raw token is not found", async () => {
    expect(await User.withResetPasswordToken("random-token")).toBeNull();
  });
});

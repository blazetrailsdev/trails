import "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { hours, minutes } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { assertEmailNotSent, assertEmailSent } from "../support/assertions.js";
import { createAdmin, createUser, newUser, swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("LockableTest", () => {
  useDeviseSchema();

  it("should respect maximum attempts configuration", async () => {
    const user = await createUser();
    await user.confirm();
    await swap(Devise, { maximumAttempts: 2 }, async () => {
      for (let i = 0; i < 2; i++) await user.isValidForAuthentication(() => false);
      expect((await user.reload()).isAccessLocked()).toBeTruthy();
    });
  });

  it("should increment failed_attempts on successful validation if the user is already locked", async () => {
    const user = await createUser();
    await user.confirm();

    await swap(Devise, { maximumAttempts: 2 }, async () => {
      for (let i = 0; i < 2; i++) await user.isValidForAuthentication(() => false);
      expect((await user.reload()).isAccessLocked()).toBeTruthy();
    });

    await user.isValidForAuthentication(() => true);
    expect((await user.reload()).failed_attempts).toEqual(3);
  });

  it("should not touch failed_attempts if lock_strategy is none", async () => {
    const user = await createUser();
    await user.confirm();
    await swap(Devise, { lockStrategy: "none", maximumAttempts: 2 }, async () => {
      for (let i = 0; i < 3; i++) await user.isValidForAuthentication(() => false);
      expect(user.isAccessLocked()).toBeFalsy();
      expect(user.failed_attempts).toEqual(0);
    });
  });

  it("should read failed_attempts from database when incrementing", async () => {
    const user = await createUser();
    const initialFailedAttempts = user.failed_attempts!;
    const sameUser = await User.find<typeof User>(user.id);

    await user.incrementFailedAttempts();
    await sameUser.incrementFailedAttempts();

    expect((await user.reload()).failed_attempts).toEqual(initialFailedAttempts + 2);
  });

  it("reset_failed_attempts! updates the failed attempts counter back to 0", async () => {
    const user = await createUser({ failed_attempts: 3 });
    expect(user.failed_attempts).toEqual(3);

    await user.resetFailedAttemptsBang();
    expect(user.failed_attempts).toEqual(0);

    await user.resetFailedAttemptsBang();
    expect(user.failed_attempts).toEqual(0);
  });

  it("reset_failed_attempts! does not run model validations", async () => {
    const user = await createUser({ failed_attempts: 1 });
    const afterValidationCallback = vi.spyOn(user, "afterValidationCallback");

    expect(await user.resetFailedAttemptsBang()).toBeTruthy();
    expect(afterValidationCallback).not.toHaveBeenCalled();
    expect(user.failed_attempts).toEqual(0);
  });

  it("reset_failed_attempts! does not try to reset if not using failed attempts strategy", async () => {
    const admin = await createAdmin();

    expect(admin).not.toRespondTo("failed_attempts");
    expect(await admin.resetFailedAttemptsBang()).toBeFalsy();
  });

  it("should be valid for authentication with a unlocked user", async () => {
    const user = await createUser();
    await user.lockAccessBang();
    await user.unlockAccessBang();
    expect(await user.isValidForAuthentication(() => true)).toBeTruthy();
  });

  it("should verify whether a user is locked or not", async () => {
    const user = await createUser();
    expect(user.isAccessLocked()).toBeFalsy();
    await user.lockAccessBang();
    expect(user.isAccessLocked()).toBeTruthy();
  });

  it("active_for_authentication? should be the opposite of locked?", async () => {
    const user = await createUser();
    await user.confirm();
    expect(await user.isActiveForAuthentication()).toBeTruthy();
    await user.lockAccessBang();
    expect(await user.isActiveForAuthentication()).toBeFalsy();
  });

  it("should unlock a user by cleaning locked_at, failed_attempts and unlock_token", async () => {
    const user = await createUser();
    await user.lockAccessBang();
    expect((await user.reload()).locked_at).not.toBeNull();
    expect((await user.reload()).unlock_token).not.toBeNull();

    await user.unlockAccessBang();
    expect((await user.reload()).locked_at).toBeNull();
    expect((await user.reload()).unlock_token).toBeNull();
    expect((await user.reload()).failed_attempts).toEqual(0);
  });

  it("new user should not be locked and should have zero failed_attempts", async () => {
    expect(newUser().isAccessLocked()).toBeFalsy();
    expect((await createUser()).failed_attempts).toEqual(0);
  });

  it("should unlock user after unlock_in period", async () => {
    await swap(Devise, { unlockIn: hours(3) }, () => {
      const user = newUser();
      user.locked_at = hours(2).ago() as Time;
      expect(user.isAccessLocked()).toBeTruthy();

      Devise.unlockIn = hours(1);
      expect(user.isAccessLocked()).toBeFalsy();
    });
  });

  it("should not unlock in 'unlock_in' if :time unlock strategy is not set", async () => {
    await swap(Devise, { unlockStrategy: "email" }, () => {
      const user = newUser();
      user.locked_at = hours(2).ago() as Time;
      expect(user.isAccessLocked()).toBeTruthy();
    });
  });

  it("should set unlock_token when locking", async () => {
    const user = await createUser();
    expect(user.unlock_token).toBeNull();
    await user.lockAccessBang();
    expect(user.unlock_token).not.toBeNull();
  });

  it("should never generate the same unlock token for different users", async () => {
    const unlockTokens: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const user = await createUser();
      await user.lockAccessBang();
      const token = user.unlock_token;
      expect(unlockTokens).not.toContainEqual(token);
      unlockTokens.push(token);
    }
  });

  it("should not generate unlock_token when :email is not an unlock strategy", async () => {
    await swap(Devise, { unlockStrategy: "time" }, async () => {
      const user = await createUser();
      await user.lockAccessBang();
      expect(user.unlock_token).toBeNull();
    });
  });

  it("should send email with unlock instructions when :email is an unlock strategy", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      const user = await createUser();
      await assertEmailSent(async () => {
        await user.lockAccessBang();
      });
    });
  });

  it("doesn't send email when you pass option send_instructions to false", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      const user = await createUser();
      await assertEmailNotSent(async () => {
        await user.lockAccessBang({ sendInstructions: false });
      });
    });
  });

  it("sends email when you pass options other than send_instructions", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      const user = await createUser();
      await assertEmailSent(async () => {
        await user.lockAccessBang({ foo: "bar", bar: "foo" } as object);
      });
    });
  });

  it("should not send email with unlock instructions when :email is not an unlock strategy", async () => {
    await swap(Devise, { unlockStrategy: "time" }, async () => {
      const user = await createUser();
      await assertEmailNotSent(async () => {
        await user.lockAccessBang();
      });
    });
  });

  it("should find and unlock a user automatically based on raw token", async () => {
    const user = await createUser();
    const raw = await user.sendUnlockInstructions();
    const lockedUser = await User.unlockAccessByToken(raw);
    expect(lockedUser).toEqualRuby(user);
    expect((await user.reload()).isAccessLocked()).toBeFalsy();
  });

  it("should return a new record with errors when a invalid token is given", async () => {
    const lockedUser = await User.unlockAccessByToken("invalid_token");
    expect(lockedUser.isPersisted()).toBeFalsy();
    expect(lockedUser.errors.get("unlock_token").join("")).toEqual("is invalid");
  });

  it("should return a new record with errors when a blank token is given", async () => {
    const lockedUser = await User.unlockAccessByToken("");
    expect(lockedUser.isPersisted()).toBeFalsy();
    expect(lockedUser.errors.added("unlock_token", ":blank")).toBeTruthy();
  });

  it("should find a user to send unlock instructions", async () => {
    const user = await createUser();
    await user.lockAccessBang();
    const unlockUser = await User.sendUnlockInstructions({ email: user.email });
    expect(unlockUser).toEqualRuby(user);
  });

  it("should return a new user if no email was found", async () => {
    const unlockUser = await User.sendUnlockInstructions({ email: "invalid@example.com" });
    expect(unlockUser.isPersisted()).toBeFalsy();
  });

  it("should add error to new user email if no email was found", async () => {
    const unlockUser = await User.sendUnlockInstructions({ email: "invalid@example.com" });
    expect(unlockUser.errors.get("email").join("")).toEqual("not found");
  });

  it("should find a user to send unlock instructions by authentication_keys", async () => {
    await swap(Devise, { authenticationKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const unlockUser = await User.sendUnlockInstructions({
        email: user.email,
        username: user.username,
      });
      expect(unlockUser).toEqualRuby(user);
    });
  });

  it("should require all unlock_keys", async () => {
    await swap(Devise, { unlockKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const unlockUser = await User.sendUnlockInstructions({ email: user.email });
      expect(unlockUser.isPersisted()).toBeFalsy();
      expect(unlockUser.errors.added("username", ":blank")).toBeTruthy();
    });
  });

  it("should not be able to send instructions if the user is not locked", async () => {
    const user = await createUser();
    expect(await user.resendUnlockInstructions()).toBeFalsy();
    expect(user.isAccessLocked()).toBeFalsy();
    expect(user.errors.get("email").join("")).toEqual("was not locked");
  });

  it("should not be able to send instructions if the user if not locked and have username as unlock key", async () => {
    await swap(Devise, { unlockKeys: ["username"] }, async () => {
      const user = await createUser();
      expect(await user.resendUnlockInstructions()).toBeFalsy();
      expect(user.isAccessLocked()).toBeFalsy();
      expect(user.errors.get("username").join("")).toEqual("was not locked");
    });
  });

  it("should unlock account if lock has expired and increase attempts on failure", async () => {
    await swap(Devise, { unlockIn: minutes(1) }, async () => {
      const user = await createUser();
      await user.confirm();

      user.failed_attempts = 2;
      user.locked_at = minutes(2).ago() as Time;

      await user.isValidForAuthentication(() => false);
      expect(user.failed_attempts).toEqual(1);
    });
  });

  it("should unlock account if lock has expired on success", async () => {
    await swap(Devise, { unlockIn: minutes(1) }, async () => {
      const user = await createUser();
      await user.confirm();

      user.failed_attempts = 2;
      user.locked_at = minutes(2).ago() as Time;

      await user.isValidForAuthentication(() => true);
      expect(user.failed_attempts).toEqual(0);
      expect(user.locked_at).toBeNull();
    });
  });

  it("required_fields should contain the all the fields when all the strategies are enabled", async () => {
    await swap(Devise, { unlockStrategy: "both" }, async () => {
      await swap(Devise, { lockStrategy: "failedAttempts" }, () => {
        expect(Devise.Models!.Lockable!.requiredFields(User as never)).toEqual([
          "failed_attempts",
          "locked_at",
          "unlock_token",
        ]);
      });
    });
  });

  it("required_fields should contain only failed_attempts and locked_at when the strategies are time and failed_attempts are enabled", async () => {
    await swap(Devise, { unlockStrategy: "time" }, async () => {
      await swap(Devise, { lockStrategy: "failedAttempts" }, () => {
        expect(Devise.Models!.Lockable!.requiredFields(User as never)).toEqual([
          "failed_attempts",
          "locked_at",
        ]);
      });
    });
  });

  it("required_fields should contain only failed_attempts and unlock_token when the strategies are token and failed_attempts are enabled", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      await swap(Devise, { lockStrategy: "failedAttempts" }, () => {
        expect(Devise.Models!.Lockable!.requiredFields(User as never)).toEqual([
          "failed_attempts",
          "unlock_token",
        ]);
      });
    });
  });

  it("should not return a locked unauthenticated message if in paranoid mode", async () => {
    await swap(Devise, { paranoid: ":true" }, async () => {
      const user = await createUser();
      user.failed_attempts = Devise.maximumAttempts + 1;
      await user.lockAccessBang();

      expect(await user.unauthenticatedMessage()).toEqual(":invalid");
    });
  });

  it("should return last attempt message if user made next-to-last attempt of password entering", async () => {
    await swap(Devise, { lastAttemptWarning: true, lockStrategy: "failedAttempts" }, async () => {
      const user = await createUser();
      user.failed_attempts = Devise.maximumAttempts - 2;
      expect(await user.unauthenticatedMessage()).toEqual(":invalid");

      user.failed_attempts = Devise.maximumAttempts - 1;
      expect(await user.unauthenticatedMessage()).toEqual(":last_attempt");

      user.failed_attempts = Devise.maximumAttempts;
      expect(await user.unauthenticatedMessage()).toEqual(":locked");
    });
  });

  it("should not return last attempt message if last_attempt_warning is disabled", async () => {
    await swap(Devise, { lastAttemptWarning: false, lockStrategy: "failedAttempts" }, async () => {
      const user = await createUser();
      user.failed_attempts = Devise.maximumAttempts - 1;
      expect(await user.unauthenticatedMessage()).toEqual(":invalid");
    });
  });

  it("should return locked message if user was programatically locked", async () => {
    const user = await createUser();
    await user.lockAccessBang();
    expect(await user.unauthenticatedMessage()).toEqual(":locked");
  });

  it("unlock_strategy_enabled? should return true for both, email, and time strategies if :both is used", async () => {
    await swap(Devise, { unlockStrategy: "both" }, async () => {
      const user = await createUser();
      expect(user.isUnlockStrategyEnabled("both")).toEqual(true);
      expect(user.isUnlockStrategyEnabled("time")).toEqual(true);
      expect(user.isUnlockStrategyEnabled("email")).toEqual(true);
      expect(user.isUnlockStrategyEnabled("none")).toEqual(false);
      expect(user.isUnlockStrategyEnabled("anUndefinedStrategy")).toEqual(false);
    });
  });

  it("unlock_strategy_enabled? should return true only for the configured strategy", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      const user = await createUser();
      expect(user.isUnlockStrategyEnabled("both")).toEqual(false);
      expect(user.isUnlockStrategyEnabled("time")).toEqual(false);
      expect(user.isUnlockStrategyEnabled("email")).toEqual(true);
      expect(user.isUnlockStrategyEnabled("none")).toEqual(false);
      expect(user.isUnlockStrategyEnabled("anUndefinedStrategy")).toEqual(false);
    });
  });
});

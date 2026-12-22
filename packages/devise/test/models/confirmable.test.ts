import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { describe, expect, it, vi } from "vitest";
import { TimeZone, days, years, zone } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { Devise } from "../../lib/index.js";
import { DEVISE_ORM, useDeviseSchema } from "../orm/active-record.js";
import { assertBlank, assertEmailNotSent, assertEmailSent } from "../support/assertions.js";
import { createAdmin, createUser, newUser, swap, validAttributes } from "../support/helpers.js";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { User } from "../trails-app/app/active-record/user.js";

interface Callback {
  filter: unknown;
}

type CallbackChains = Record<
  "_commitCallbacks" | "_createCallbacks" | "_updateCallbacks",
  { entries: Callback[] }
>;

function timeZone(): TimeZone {
  return zone() || TimeZone.find("UTC")!;
}

describe("ConfirmableTest", () => {
  useDeviseSchema();

  it("should set callbacks to send the mail", () => {
    const chains = User as unknown as CallbackChains;
    /* eslint-disable vitest/no-conditional-expect, vitest/no-conditional-in-test */
    if (DEVISE_ORM === "active_record") {
      const definedCallbacks = chains._commitCallbacks.entries.map((c) => c.filter);
      expect(definedCallbacks).toContainEqual(":sendOnCreateConfirmationInstructions");
      expect(definedCallbacks).toContainEqual(":sendReconfirmationInstructions");
    } else if (DEVISE_ORM === "mongoid") {
      expect(chains._createCallbacks.entries.map((c) => c.filter)).toContainEqual(
        ":sendOnCreateConfirmationInstructions",
      );
      expect(chains._updateCallbacks.entries.map((c) => c.filter)).toContainEqual(
        ":sendReconfirmationInstructions",
      );
    }
    /* eslint-enable vitest/no-conditional-expect, vitest/no-conditional-in-test */
  });

  it("should generate confirmation token after creating a record", async () => {
    expect(newUser().confirmation_token).toBeNull();
    expect((await createUser()).confirmation_token).not.toBeNull();
  });

  it("should never generate the same confirmation token for different users", async () => {
    const confirmationTokens: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const token = (await createUser()).confirmation_token;
      expect(confirmationTokens).not.toContainEqual(token);
      confirmationTokens.push(token);
    }
  });

  it("should confirm a user by updating confirmed at", async () => {
    const user = await createUser();
    expect(user.confirmed_at).toBeNull();
    expect(await user.confirm()).toBeTruthy();
    expect(user.confirmed_at).not.toBeNull();
  });

  it("should verify whether a user is confirmed or not", async () => {
    expect(newUser().isConfirmed()).toBeFalsy();
    const user = await createUser();
    expect(user.isConfirmed()).toBeFalsy();
    await user.confirm();
    expect(user.isConfirmed()).toBeTruthy();
  });

  it("should not confirm a user already confirmed", async () => {
    const user = await createUser();
    expect(await user.confirm()).toBeTruthy();
    assertBlank(user.errors.get("email"));

    expect(await user.confirm()).toBeFalsy();
    expect(user.errors.get("email").join("")).toEqual(
      "was already confirmed, please try signing in",
    );
  });

  it("should find and confirm a user automatically based on the raw token", async () => {
    const user = await createUser();
    const raw = user.rawConfirmationToken();
    const confirmedUser = await User.confirmByToken(raw);
    expect(confirmedUser).toEqualRuby(user);
    expect((await user.reload()).isConfirmed()).toBeTruthy();
  });

  it("should return a new record with errors when a invalid token is given", async () => {
    const confirmedUser = await User.confirmByToken("invalid_confirmation_token");
    expect(confirmedUser.isPersisted()).toBeFalsy();
    expect(confirmedUser.errors.get("confirmation_token").join("")).toEqual("is invalid");
  });

  it("should return a new record with errors when a blank token is given", async () => {
    const confirmedUser = await User.confirmByToken("");
    expect(confirmedUser.isPersisted()).toBeFalsy();
    expect(confirmedUser.errors.added("confirmation_token", ":blank")).toBeTruthy();
  });

  it("should return a new record with errors when a blank token is given and a record exists on the database", async () => {
    const user = await createUser({ confirmation_token: "" });

    const confirmedUser = await User.confirmByToken("");

    expect((await user.reload()).isConfirmed()).toBeFalsy();
    expect(confirmedUser.errors.added("confirmation_token", ":blank")).toBeTruthy();
  });

  it("should return a new record with errors when a nil token is given and a record exists on the database", async () => {
    const user = await createUser({ confirmation_token: null });

    const confirmedUser = await User.confirmByToken(null);

    expect((await user.reload()).isConfirmed()).toBeFalsy();
    expect(confirmedUser.errors.added("confirmation_token", ":blank")).toBeTruthy();
  });

  it("should generate errors for a user email if user is already confirmed", async () => {
    const user = await createUser();
    user.confirmed_at = Time.now();
    await user.save();
    const confirmedUser = await User.confirmByToken(user.rawConfirmationToken());
    expect(confirmedUser.isConfirmed()).toBeTruthy();
    expect(confirmedUser.errors.get("email").join("")).toEqual(
      "was already confirmed, please try signing in",
    );
  });

  it("should show error when a token has already been used", async () => {
    const user = await createUser();
    const raw = user.rawConfirmationToken();
    await User.confirmByToken(raw);
    expect((await user.reload()).isConfirmed()).toBeTruthy();

    const confirmedUser = await User.confirmByToken(raw);
    expect(confirmedUser.errors.get("email").join("")).toEqual(
      "was already confirmed, please try signing in",
    );
  });

  it("should send confirmation instructions by email", async () => {
    await assertEmailSent("mynewuser@example.com", async () => {
      await createUser({ email: "mynewuser@example.com" });
    });
  });

  it("should not send confirmation when trying to save an invalid user", async () => {
    await assertEmailNotSent(async () => {
      const user = newUser();
      vi.spyOn(user, "isValid").mockResolvedValue(false);
      await user.save();
    });
  });

  it("should not generate a new token neither send e-mail if skip_confirmation! is invoked", async () => {
    const user = newUser();
    user.skipConfirmationBang();

    await assertEmailNotSent(async () => {
      await user.saveBang();
      expect(user.confirmation_token).toBeNull();
      expect(user.confirmed_at).not.toBeNull();
    });
  });

  it("should skip confirmation e-mail without confirming if skip_confirmation_notification! is invoked", async () => {
    const user = newUser();
    user.skipConfirmationNotificationBang();

    await assertEmailNotSent(async () => {
      await user.saveBang();
      expect(user.isConfirmed()).toBeFalsy();
    });
  });

  it("should not send confirmation when no email is provided", async () => {
    await assertEmailNotSent(async () => {
      const user = newUser();
      user.email = "";
      await user.save({ validate: false });
    });
  });

  it("should find a user to send confirmation instructions", async () => {
    const user = await createUser();
    const confirmationUser = await User.sendConfirmationInstructions({ email: user.email });
    expect(confirmationUser).toEqualRuby(user);
  });

  it("should return a new user if no email was found", async () => {
    const confirmationUser = await User.sendConfirmationInstructions({
      email: "invalid@example.com",
    });
    expect(confirmationUser.isPersisted()).toBeFalsy();
  });

  it("should add error to new user email if no email was found", async () => {
    const confirmationUser = await User.sendConfirmationInstructions({
      email: "invalid@example.com",
    });
    expect(confirmationUser.errors.get("email")).toBeTruthy();
    expect(confirmationUser.errors.get("email").join("")).toEqual("not found");
  });

  it("should send email instructions for the user confirm its email", async () => {
    const user = await createUser();
    await assertEmailSent(user.email, async () => {
      await User.sendConfirmationInstructions({ email: user.email });
    });
  });

  it("should always have confirmation token when email is sent", async () => {
    const user = newUser();
    user.isConfirmationRequired = () => false;
    await user.save();
    await user.sendConfirmationInstructions();
    expect((await user.reload()).confirmation_token).not.toBeNull();
  });

  it("should not resend email instructions if the user change their email", async () => {
    const user = await createUser();
    user.email = "new_test@example.com";
    await assertEmailNotSent(async () => {
      await user.saveBang();
    });
  });

  it("should not reset confirmation status or token when updating email", async () => {
    const user = await createUser();
    const originalToken = user.confirmation_token;
    await user.confirm();
    user.email = "new_test@example.com";
    await user.saveBang();

    await user.reload();
    expect(user.isConfirmed()).toBeTruthy();
    expect(user.confirmation_token).toEqual(originalToken);
  });

  it("should not be able to send instructions if the user is already confirmed", async () => {
    const user = await createUser();
    await user.confirm();
    expect(await user.resendConfirmationInstructions()).toBeFalsy();
    expect(user.isConfirmed()).toBeTruthy();
    expect(user.errors.get("email").join("")).toEqual(
      "was already confirmed, please try signing in",
    );
  });

  it("confirm time should fallback to devise confirm in default configuration", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(1) }, async () => {
      const user = await createUser();
      user.confirmation_sent_at = days(2).ago() as Time;
      expect(await user.isActiveForAuthentication()).toBeFalsy();

      Devise.allowUnconfirmedAccessFor = days(3);
      expect(await user.isActiveForAuthentication()).toBeTruthy();
    });
  });

  it("should be active when confirmation sent at is not overpast", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(5) }, async () => {
      Devise.allowUnconfirmedAccessFor = days(5);
      const user = await createUser();

      user.confirmation_sent_at = days(4).ago() as Time;
      expect(await user.isActiveForAuthentication()).toBeTruthy();

      user.confirmation_sent_at = days(5).ago() as Time;
      expect(await user.isActiveForAuthentication()).toBeFalsy();
    });
  });

  it("should be active when already confirmed", async () => {
    const user = await createUser();
    expect(user.isConfirmed()).toBeFalsy();
    expect(await user.isActiveForAuthentication()).toBeFalsy();

    await user.confirm();
    expect(user.isConfirmed()).toBeTruthy();
    expect(await user.isActiveForAuthentication()).toBeTruthy();
  });

  it("should not be active when confirm in is zero", async () => {
    await swap(Devise, {}, async () => {
      Devise.allowUnconfirmedAccessFor = days(0);
      const user = await createUser();
      user.confirmation_sent_at = timeZone().today() as never;
      expect(await user.isActiveForAuthentication()).toBeFalsy();
    });
  });

  it("should not be active when confirm period is set to 0 days", async () => {
    await swap(Devise, {}, async () => {
      Devise.allowUnconfirmedAccessFor = days(0);
      const user = await createUser();

      try {
        travelTo(timeZone().today());
        user.confirmation_sent_at = timeZone().today() as never;
        expect(await user.isActiveForAuthentication()).toBeFalsy();
      } finally {
        travelBack();
      }
    });
  });

  it("should be active when we set allow_unconfirmed_access_for to nil", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: null }, async () => {
      const user = await createUser();
      user.confirmation_sent_at = timeZone().today() as never;
      expect(await user.isActiveForAuthentication()).toBeTruthy();
    });
  });

  it("should not be active without confirmation", async () => {
    const user = await createUser();
    user.confirmation_sent_at = null;
    await user.save();
    expect(await (await user.reload()).isActiveForAuthentication()).toBeFalsy();
  });

  it("should be active without confirmation when confirmation is not required", async () => {
    const user = await createUser();
    user.isConfirmationRequired = () => false;
    user.confirmation_sent_at = null;
    await user.save();
    expect(await (await user.reload()).isActiveForAuthentication()).toBeTruthy();
  });

  it("should not break when a user tries to reset their password in the case where confirmation is not required and confirm_within is set", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      const user = await createUser();
      user.isConfirmationRequired = () => false;
      user.confirmation_sent_at = null;
      await user.save();
      expect(await (await user.reload()).confirm()).toBeTruthy();
    });
  });

  it("should find a user to send email instructions for the user confirm its email by authentication_keys", async () => {
    await swap(Devise, { authenticationKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const confirmUser = await User.sendConfirmationInstructions({
        email: user.email,
        username: user.username,
      });
      expect(confirmUser).toEqualRuby(user);
    });
  });

  it("should require all confirmation_keys", async () => {
    await swap(Devise, { confirmationKeys: ["username", "email"] }, async () => {
      const user = await createUser();
      const confirmUser = await User.sendConfirmationInstructions({ email: user.email });
      expect(confirmUser.isPersisted()).toBeFalsy();
      expect(confirmUser.errors.added("username", ":blank")).toBeTruthy();
    });
  });

  async function confirmUserByTokenWithConfirmationSentAt(
    confirmationSentAt: unknown,
  ): Promise<unknown> {
    const user = await createUser();
    await user.updateAttribute("confirmation_sent_at", confirmationSentAt);
    const confirmedUser = await User.confirmByToken(user.rawConfirmationToken());
    expect(confirmedUser).toEqualRuby(user);
    return (await user.reload()).isConfirmed();
  }

  it("should accept confirmation email token even after 5 years when no expiration is set", async () => {
    expect(await confirmUserByTokenWithConfirmationSentAt(years(5).ago())).toBeTruthy();
  });

  it("should accept confirmation email token after 2 days when expiration is set to 3 days", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      expect(await confirmUserByTokenWithConfirmationSentAt(days(2).ago())).toBeTruthy();
    });
  });

  it("should not accept confirmation email token after 4 days when expiration is set to 3 days", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      expect(await confirmUserByTokenWithConfirmationSentAt(days(4).ago())).toBeFalsy();
    });
  });

  it("do not generate a new token on resend", async () => {
    let user = await createUser();
    const old = user.confirmation_token;
    user = await User.find<typeof User>(user.id);
    await user.resendConfirmationInstructions();
    expect(old).toEqual(user.confirmation_token);
  });

  it("generate a new token after first has expired", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      let user = await createUser();
      const old = user.confirmation_token;
      await user.updateAttribute("confirmation_sent_at", days(4).ago());
      user = await User.find<typeof User>(user.id);
      await user.resendConfirmationInstructions();
      expect(old).not.toEqual(user.confirmation_token);
    });
  });

  it("should call after_confirmation if confirmed", async () => {
    const user = await createUser();
    user.afterConfirmation = function (this: User) {
      this.username = String(this.username ?? "") + "updated";
    };
    const old = user.username;
    expect(await user.confirm()).toBeTruthy();
    expect(old).not.toEqual(user.username);
  });

  it("should not call after_confirmation if not confirmed", async () => {
    const user = await createUser();
    expect(await user.confirm()).toBeTruthy();
    user.afterConfirmation = function (this: User) {
      this.username = String(this.username ?? "") + "updated";
    };
    const old = user.username;
    expect(await user.confirm()).toBeFalsy();
    expect(old).toEqual(user.username);
  });

  it("should always perform validations upon confirm when ensure valid true", async () => {
    const admin = await createAdmin();
    vi.spyOn(admin, "isValid").mockResolvedValue(false);
    expect(await admin.confirm({ ensureValid: true })).toBeFalsy();
  });
});

describe("ReconfirmableTest", () => {
  useDeviseSchema();

  it("should not worry about validations on confirm even with reconfirmable", async () => {
    const admin = await createAdmin();
    admin.reset_password_token = "a";
    expect(await admin.confirm()).toBeTruthy();
  });

  it("should generate confirmation token after changing email", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    const residualToken = admin.confirmation_token;
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.confirmation_token).not.toEqual(residualToken);
  });

  it("should not regenerate confirmation token or require reconfirmation if skipping reconfirmation after changing email", async () => {
    const admin = await createAdmin();
    const originalToken = admin.confirmation_token;
    expect(await admin.confirm()).toBeTruthy();
    admin.skipReconfirmationBang();
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.isConfirmed()).toBeTruthy();
    expect(admin.isPendingReconfirmation()).toBeFalsy();
    expect(admin.confirmation_token).toEqual(originalToken);
  });

  it("should skip sending reconfirmation email when email is changed and skip_confirmation_notification! is invoked", async () => {
    const admin = await createAdmin();
    admin.skipConfirmationNotificationBang();

    await assertEmailNotSent(async () => {
      await admin.update({ email: "new_test@example.com" });
    });
  });

  it("should regenerate confirmation token after changing email", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    expect(await admin.update({ email: "old_test@example.com" })).toBeTruthy();
    const token = admin.confirmation_token;
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.confirmation_token).not.toEqual(token);
  });

  it("should send confirmation instructions by email after changing email", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    await assertEmailSent("new_test@example.com", async () => {
      expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    });
    expect(ActionMailer.Base.deliveries.at(-1)!.body().encoded()).toMatch("new_test@example.com");
  });

  it("should send confirmation instructions by email after changing email from nil", async () => {
    const admin = await createAdmin({ email: null });
    await assertEmailSent("new_test@example.com", async () => {
      expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    });
    expect(ActionMailer.Base.deliveries.at(-1)!.body().encoded()).toMatch("new_test@example.com");
  });

  it("should not send confirmation by email after changing password", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    await assertEmailNotSent(async () => {
      expect(
        await admin.update({ password: "newpass", passwordConfirmation: "newpass" }),
      ).toBeTruthy();
    });
  });

  it("should not send confirmation by email after changing to a blank email", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    await assertEmailNotSent(async () => {
      admin.email = "";
      await admin.save({ validate: false });
    });
  });

  it("should stay confirmed when email is changed", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.isConfirmed()).toBeTruthy();
  });

  it("should update email only when it is confirmed", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.email).not.toEqual("new_test@example.com");
    expect(await admin.confirm()).toBeTruthy();
    expect(admin.email).toEqual("new_test@example.com");
  });

  it("should not allow admin to get past confirmation email by resubmitting their new address", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.email).not.toEqual("new_test@example.com");
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    expect(admin.email).not.toEqual("new_test@example.com");
  });

  it("should find a admin by send confirmation instructions with unconfirmed_email", async () => {
    const admin = await createAdmin();
    expect(await admin.confirm()).toBeTruthy();
    expect(await admin.update({ email: "new_test@example.com" })).toBeTruthy();
    const confirmationAdmin = await Admin.sendConfirmationInstructions({
      email: admin.unconfirmed_email,
    });
    expect(confirmationAdmin).toEqualRuby(admin);
  });

  it("should return a new admin if no email or unconfirmed_email was found", async () => {
    const confirmationAdmin = await Admin.sendConfirmationInstructions({
      email: "invalid@email.com",
    });
    expect(confirmationAdmin.isPersisted()).toBeFalsy();
  });

  it("should add error to new admin email if no email or unconfirmed_email was found", async () => {
    const confirmationAdmin = await Admin.sendConfirmationInstructions({
      email: "invalid@email.com",
    });
    expect(confirmationAdmin.errors.get("email")).toBeTruthy();
    expect(confirmationAdmin.errors.get("email").join("")).toEqual("not found");
  });

  it("should find admin with email in unconfirmed_emails", async () => {
    let admin = await createAdmin();
    admin.unconfirmed_email = "new_test@email.com";
    expect(await admin.save()).toBeTruthy();
    admin = await Admin.findByUnconfirmedEmailWithErrors({ email: "new_test@email.com" });
    expect(admin.isPersisted()).toBeTruthy();
  });

  it("required_fields should contain the fields that Devise uses", () => {
    expect(Devise.Models!.Confirmable!.requiredFields(User)).toEqual([
      "confirmation_token",
      "confirmed_at",
      "confirmation_sent_at",
    ]);
  });

  it("required_fields should also contain unconfirmable when reconfirmable_email is true", () => {
    expect(Devise.Models!.Confirmable!.requiredFields(Admin)).toEqual([
      "confirmation_token",
      "confirmed_at",
      "confirmation_sent_at",
      "unconfirmed_email",
    ]);
  });

  it("should not require reconfirmation after creating a record", async () => {
    const admin = await createAdmin();
    expect(admin.isPendingReconfirmation()).toBeFalsy();
  });

  it("should not require reconfirmation after creating a record with #save called in callback", async () => {
    class WithSaveInCallback extends Admin {
      static {
        this.afterCreate(":save");
      }
    }

    const attributes = validAttributes();
    delete attributes.username;
    const admin = await WithSaveInCallback.create(attributes);
    expect(admin.isPendingReconfirmation()).toBeFalsy();
  });

  it("should require reconfirmation after creating a record and updating the email", async () => {
    const admin = await createAdmin();
    expect(admin._bypassConfirmationPostpone).toBeFalsy();
    admin.email = "new_test@email.com";
    await admin.save();
    expect(admin.isPendingReconfirmation()).toBeTruthy();
  });

  it("should notify previous email on email change when configured", async () => {
    await swap(Devise, { sendEmailChangedNotification: true }, async () => {
      const admin = await createAdmin();
      const originalEmail = admin.email;

      await assertDifference(
        () => ActionMailer.Base.deliveries.length,
        2,
        async () => {
          expect(await admin.update({ email: "new-email@example.com" })).toBeTruthy();
        },
      );
      expect(String(ActionMailer.Base.deliveries.at(-2)!.get("to"))).toEqual(originalEmail);
      expect(String(ActionMailer.Base.deliveries.at(-1)!.get("to"))).toEqual(
        "new-email@example.com",
      );

      await assertEmailNotSent(async () => {
        expect(await admin.confirm()).toBeTruthy();
      });
    });
  });
});

import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { days, hours, isBlank, isPresent, years } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { Time } from "@blazetrails/date";
import { stringifyKeys } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Message } from "@blazetrails/mail";
import { AcceptanceToken, Devise, DeviseInvitable } from "../../lib/index.js";
import type { Invitation } from "../../lib/invitation.js";
import { newUser, setupMailer } from "../model-tests-helper.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { Current, User } from "../trails-app/app/models/user.js";

type Generator = {
  generate(klass: unknown, column: string): Promise<[string, string]>;
};

const tokenGenerator = Devise.tokenGenerator as Generator;
const deliveries = () => ActionMailer.Base.deliveries.length;

class Validatable extends User {
  declare static passwordLength: Range<number>;

  static {
    this.devise("validatable", { passwordLength: new Range(10, 20) });
  }
}
constSet(TopLevel, "Validatable", Validatable);

type CallbackName =
  "beforeInvitationCreated" | "afterInvitationCreated" | "afterInvitationAccepted";

function assertCallbacksFired(callback: CallbackName, user: User): void {
  assertCallbacksStatus(callback, user, true);
}

function assertCallbacksNotFired(callback: CallbackName, user: User): void {
  assertCallbacksStatus(callback, user, null);
}

function assertCallbacksStatus(callback: CallbackName, user: User, fired: boolean | null): void {
  const result = user[`${callback}CallbackWorks`] ?? null;
  expect(result).toEqual(fired);
}

function stubInviteFor(value: unknown): void {
  vi.spyOn(User, "inviteFor", "get").mockReturnValue(value as number);
}

describe("InvitableTest", () => {
  useTransactionalTests();

  beforeEach(() => {
    setupMailer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should not generate invitation token after creating a record", async () => {
    expect(await newUser().invitationToken).toBeNull();
  });

  it("accepting_invitation? does not warn before invitation acceptance", () => {
    const warn = vi.spyOn(process.stderr, "write");
    expect(newUser().isAcceptingInvitation()).toBeFalsy();
    const warnings = warn.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(warnings).not.toContain("instance variable @accepting_invitation not initialized");
  });

  it("should update the invitations count counter cache", async () => {
    const currentUser = newUser();
    for (let index = 0; index < 2; index++) {
      await User.inviteBang({ email: `valid${index}@email.com` }, currentUser);
    }
    expect((await currentUser.reload()).invitations_count).toEqual(2);
  });

  it("should not generate the raw invitation token after creating a record", () => {
    expect(newUser().rawInvitationToken).toBeNull();
  });

  it("should regenerate invitation token each time", async () => {
    let user = newUser();
    await user.inviteBang();

    expect(await user.invitationToken).not.toBeNull();
    expect(user.rawInvitationToken).not.toBeNull();
    expect(await user.invitationCreatedAt).not.toBeNull();

    for (let i = 0; i < 3; i++) {
      user = (await User.find(user.id)) as User;

      const token = await user.invitationToken;
      await user.inviteBang();
      expect(await user.invitationToken).not.toBe(token);
      expect(user.rawInvitationToken).not.toBeNull();
    }
  });

  it('should regenerate invitation token each time even if "skip_invitation" was true', async () => {
    let user = newUser();
    user.skipInvitation = true;
    await user.inviteBang();

    expect(await user.invitationToken).not.toBeNull();
    expect(await user.invitationCreatedAt).not.toBeNull();

    for (let i = 0; i < 3; i++) {
      user = (await User.find(user.id)) as User;
      user.skipInvitation = true;

      const token = await user.invitationToken;
      await user.inviteBang();
      expect(await user.invitationToken).not.toBe(token);
      expect(await user.invitationToken).not.toBeNull();
      expect(user.rawInvitationToken).not.toBeNull();
    }
  });

  it("should alias the invitation_token method with encrypted_invitation_token", async () => {
    const user = newUser();
    await user.inviteBang();
    expect(await user.encryptedInvitationToken).toEqual(await user.invitationToken);
  });

  it("should return the correct raw_invitation_token ", async () => {
    const user = newUser();
    const [raw, enc] = await tokenGenerator.generate(
      DeviseInvitable.Invitation,
      "invitation_token",
    );
    vi.spyOn(tokenGenerator, "generate").mockResolvedValue([raw, enc]);
    await user.inviteBang();
    const payload = AcceptanceToken.decode(user.rawInvitationToken!)!;

    expect(user.rawInvitationToken).not.toContain(user.email);
    expect(payload.rawToken).toEqual(raw);
    expect(stringifyKeys(payload.inviteKey!)).toEqual({ email: user.email });
  });

  it("should reject a tampered encrypted invitation token", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    let token = user.rawInvitationToken!;
    token = token.slice(0, -1) + (token.at(-1) === "a" ? "b" : "a");

    const invitedUser = await User.acceptInvitationBang({ invitationToken: token });

    expect(invitedUser.errors.details.get(Symbol.for("invitationToken"))).toEqual([
      { error: ":invalid" },
    ]);
    expect((await (await user.reload()).currentInvitation)!.isPending()).toBeTruthy();
  });

  it("should accept a legacy raw token with plaintext invite keys", async () => {
    const [raw, encrypted] = await tokenGenerator.generate(
      DeviseInvitable.Invitation,
      "invitation_token",
    );
    const invitation = (await DeviseInvitable.Invitation!.createBang({
      invitable_type: "User",
      invitation_token: encrypted,
      invitation_created_at: Time.now().utc(),
      invitation_sent_at: Time.now().utc(),
      invite_key: { email: "legacy@email.com" },
    })) as Invitation;

    const invitedUser = await User.acceptInvitationBang({
      invitationToken: raw,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect(invitedUser.isPersisted()).toBeTruthy();
    expect(invitedUser.email).toEqual("legacy@email.com");
    expect(await (await invitation.reload()).invitable).toEqualRuby(invitedUser);
  });

  it("should restore placeholder invite keys from the encrypted token", async () => {
    const user = await User.inviteBang({ email: "private@email.com", skipInvitation: true });
    const acceptanceToken = user.rawInvitationToken;
    const invitation = (await user.currentInvitation)!;
    const inviteKeyDigest = invitation.invite_key_digest;
    await user.updateAttribute("email", null);

    const invitedUser = await User.acceptInvitationBang({
      invitationToken: acceptanceToken,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect(invitedUser.email).toEqual("private@email.com");
    expect((await invitation.reload()).inviteKey).toBeEmpty();
    expect(invitation.invite_key_digest).toEqual(inviteKeyDigest);
  });

  it("should set invitation created and sent at each time", async () => {
    const user = newUser();
    await user.inviteBang();
    const oldInvitationCreatedAt = days(3).ago();
    const oldInvitationSentAt = days(3).ago();
    await user.update({
      invitationSentAt: oldInvitationSentAt,
      invitationCreatedAt: oldInvitationCreatedAt,
    });
    for (let i = 0; i < 3; i++) {
      await user.inviteBang();
      expect(await user.invitationSentAt).not.toEqualRuby(oldInvitationSentAt);
      expect(await user.invitationCreatedAt).not.toEqualRuby(oldInvitationCreatedAt);
      await user.update({
        invitationSentAt: oldInvitationSentAt,
        invitationCreatedAt: oldInvitationCreatedAt,
      });
    }
  });

  it("should test invitation sent at with invite_for configuration value", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });

    stubInviteFor(null);
    await user.setInvitationSentAt(Time.now().utc());
    expect(await user.isValidInvitation()).toBeTruthy();

    stubInviteFor(null);
    await user.setInvitationSentAt(years(1).ago());
    expect(await user.isValidInvitation()).toBeTruthy();

    stubInviteFor(0);
    await user.setInvitationSentAt(Time.now().utc());
    expect(await user.isValidInvitation()).toBeTruthy();

    stubInviteFor(0);
    await user.setInvitationSentAt(days(1).ago());
    expect(await user.isValidInvitation()).toBeTruthy();

    stubInviteFor(days(1));
    await user.setInvitationSentAt(Time.now().utc());
    expect(await user.isValidInvitation()).toBeTruthy();

    stubInviteFor(days(1));
    await user.setInvitationSentAt(days(2).ago());
    expect(await user.isValidInvitation()).toBeFalsy();

    stubInviteFor(0);
    await user.setInvitationSentAt(null);
    expect(await user.isValidInvitation()).toBeFalsy();
  });

  it("should return token validity when there is invite_for", async () => {
    stubInviteFor(days(1));

    const user = await User.inviteBang({ email: "valid@email.com" });
    const validUntil = (await user.invitationSentAt)!.plus(User.inviteFor as number);

    expect(validUntil).toEqualRuby(await user.invitationDueAt());
  });

  it("should return nil for invitation due date when invite_for is nil", async () => {
    stubInviteFor(null);
    const user = await User.inviteBang({ email: "valid@email.com" });

    expect(await user.invitationDueAt()).toBeNull();
  });

  it("should return nil for invitation due date when invite_for is 0", async () => {
    stubInviteFor(0);
    const user = await User.inviteBang({ email: "valid@email.com" });

    expect(await user.invitationDueAt()).toBeNull();
  });

  it("should never generate the same invitation token for different users", async () => {
    const invitationTokens: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const user = newUser();
      await user.inviteBang();
      const token = await user.invitationToken;
      expect(invitationTokens).not.toContain(token);
      invitationTokens.push(token);
    }
  });

  it("should invite with multiple columns for invite key", async () => {
    vi.spyOn(User, "inviteKey", "get").mockReturnValue({
      email: Devise.emailRegexp,
      username: /^.+$/,
    });
    const user = await User.inviteBang({ email: "valid@email.com", username: "name" });
    expect(user.isPersisted()).toBeTruthy();
    expect(user.errors).toBeEmpty();
  });

  it("should allow non-string columns for invite key", async () => {
    vi.spyOn(User, "inviteKey", "get").mockReturnValue({
      email: Devise.emailRegexp,
      profile_id: (value: unknown) => isPresent(value),
    });
    const user = await User.inviteBang({ email: "valid@email.com", profile_id: 1 });
    expect(user.isPersisted()).toBeTruthy();
    expect(user.errors).toBeEmpty();
  });

  it("should not invite with some missing columns when invite key is an array", async () => {
    vi.spyOn(User, "inviteKey", "get").mockReturnValue({
      email: Devise.emailRegexp,
      username: /^.+$/,
      profile_id: (value: unknown) => isPresent(value),
      active: true,
    });
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(user.isNewRecord()).toBeTruthy();
    expect(user.errors).not.toBeEmpty();
    expect(user.errors.get("username")).toBeTruthy();
    expect(user.errors.get("profile_id")).toBeTruthy();
    expect(user.errors.get("active")).toBeTruthy();
    expect(user.errors.get("email")).toHaveLength(0);
  });

  it("should return mail object", async () => {
    const mail = await User.inviteMailBang({ email: "valid@email.com" });
    expect(mail).toBeInstanceOf(Message);
  });

  it("should disallow login when invited", async () => {
    const invitedUser = await User.inviteBang({ email: "valid@email.com" });
    expect(await invitedUser.isValidPassword("1234")).toBeFalsy();
  });

  it("should not accept invite without password", async () => {
    await User.inviteBang({ email: "valid@email.com" });
    await User.acceptInvitationBang({ invitationToken: Current.token });
    const user = (await User.where({ email: "valid@email.com" }).first()) as User;
    expect(await user.isInvitationAccepted()).toBeFalsy();
  });

  it("should accept invite without password if enforce is disabled", async () => {
    vi.spyOn(Devise, "requirePasswordOnAccepting", "get").mockReturnValue(false);
    await User.inviteBang({ email: "valid@email.com" });
    await User.acceptInvitationBang({ invitationToken: Current.token });
    const user = (await User.where({ email: "valid@email.com" }).first()) as User;
    expect(await user.isInvitationAccepted()).toBeTruthy();
  });

  it("should set password and password confirmation from params", async () => {
    await User.inviteBang({ email: "valid@email.com" });
    const user = await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "123456789",
      passwordConfirmation: "123456789",
    });
    expect(await user.isValidPassword("123456789")).toBeTruthy();
  });

  it("should set password and save the record", async () => {
    let user = await User.inviteBang({ email: "valid@email.com" });
    const oldEncryptedPassword = user.encrypted_password;
    user = await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "123456789",
      passwordConfirmation: "123456789",
    });
    expect(user.encrypted_password).not.toEqual(oldEncryptedPassword);
  });

  it("should not override password on invite!", async () => {
    const user = await User.inviteBang({
      email: "valid@email.com",
      password: "password",
      passwordConfirmation: "password",
      skipInvitation: true,
    });
    expect(await user.isValid()).toBeTruthy();
  });

  it("should clear invitation token and set invitation_accepted_at while accepting the password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
    await user.acceptInvitationBang();
    expect(await user.invitationToken).toBeNull();
    expect(isPresent(await user.invitationAcceptedAt)).toBeTruthy();
    expect(await user.isInvitationAccepted()).toBeTruthy();
    await user.reload();
    expect(await user.invitationToken).toBeNull();
    expect(isPresent(await user.invitationAcceptedAt)).toBeTruthy();
    expect(await user.isInvitationAccepted()).toBeTruthy();
  });

  it("should not clear invitation token or set accepted_at if record is invalid", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
    const oldEncryptedPassword = user.encrypted_password;
    await User.acceptInvitationBang({
      invitationToken: await user.invitationToken,
      password: "123456789",
      passwordConfirmation: "987654321",
    });
    await user.reload();
    expect(user.encrypted_password).toEqual(oldEncryptedPassword);
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
  });

  it("should not require reloading if invalid", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
    await user.setAttributes({ password: "123456789", passwordConfirmation: "987654321" });
    await user.acceptInvitationBang();
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
    expect(!(await user.isInvitationAccepted())).toBeTruthy();
  });

  it("should clear invitation token while resetting the password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(await user.isInvitedToSignUp()).toBeTruthy();
    const [token, enc] = await tokenGenerator.generate(User, "reset_password_token");
    user.reset_password_token = enc;
    user.reset_password_sent_at = Time.now().utc();
    await user.save();

    expect(isPresent(user.reset_password_token)).toBeTruthy();
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    await User.resetPasswordByToken({
      reset_password_token: token,
      password: "123456789",
      passwordConfirmation: "123456789",
    });
    expect((await user.reload()).reset_password_token).toBeNull();
    expect(await (await user.reload()).invitationToken).toBeNull();
    expect(await user.isInvitedToSignUp()).toBeFalsy();
  });

  it("should not accept expired invitation while resetting the password", async () => {
    stubInviteFor(days(1));
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(await user.isInvitedToSignUp()).toBeTruthy();
    await user.setInvitationSentAt(days(2).ago(Time.now().utc()));
    const [token, enc] = await tokenGenerator.generate(User, "reset_password_token");
    user.reset_password_token = enc;
    user.reset_password_sent_at = Time.now().utc();
    await user.save();

    expect(isPresent(user.reset_password_token)).toBeTruthy();
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    await User.resetPasswordByToken({
      reset_password_token: token,
      password: "123456789",
      passwordConfirmation: "123456789",
    });
    expect((await user.reload()).reset_password_token).toBeNull();
    expect(isPresent(await (await user.reload()).invitationToken)).toBeTruthy();
    expect(await (await user.reload()).isInvitedToSignUp()).toBeTruthy();
  });

  it("should not accept invitation on failing to reset the password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(await user.isInvitedToSignUp()).toBeTruthy();
    const [token, enc] = await tokenGenerator.generate(User, "reset_password_token");
    user.reset_password_token = enc;
    user.reset_password_sent_at = Time.now().utc();
    await user.save();

    expect(isPresent(user.reset_password_token)).toBeTruthy();
    expect(isPresent(await user.invitationToken)).toBeTruthy();
    await User.resetPasswordByToken({
      reset_password_token: token,
      password: "123456789",
      passwordConfirmation: "12345678",
    });
    expect(isPresent((await user.reload()).reset_password_token)).toBeTruthy();
    expect(isPresent(await (await user.reload()).invitationToken)).toBeTruthy();
    expect(await user.isInvitedToSignUp()).toBeTruthy();
  });

  it("should not set invitation_accepted_at if just resetting password", async () => {
    const user = (await User.createBang({
      email: "valid@email.com",
      password: "123456780",
    })) as User;
    expect(await user.isInvitedToSignUp()).toBeFalsy();
    const [token, enc] = await tokenGenerator.generate(User, "reset_password_token");
    user.reset_password_token = enc;
    user.reset_password_sent_at = Time.now().utc();
    await user.save();

    expect(isPresent(user.reset_password_token)).toBeTruthy();
    expect(await user.invitationToken).toBeNull();
    await User.resetPasswordByToken({
      reset_password_token: token,
      password: "123456789",
      passwordConfirmation: "123456789",
    });
    expect(await (await user.reload()).invitationToken).toBeNull();
    expect(await (await user.reload()).invitationAcceptedAt).toBeNull();
  });

  it("should reset invitation token and send invitation by email", async () => {
    const user = newUser();
    await assertDifference(deliveries, async () => {
      const token = await user.invitationToken;
      await user.inviteBang();
      expect(await user.invitationToken).not.toEqual(token);
    });
  });

  it("should return a record with invitation token and no errors to send invitation by email", async () => {
    const invitedUser = await User.inviteBang({ email: "valid@email.com" });
    expect(invitedUser.errors).toBeEmpty();
    expect(isPresent(await invitedUser.invitationToken)).toBeTruthy();
    expect(invitedUser.email).toEqual("valid@email.com");
    expect(invitedUser.isPersisted()).toBeTruthy();
  });

  it("should set all attributes with no errors", async () => {
    const invitedUser = await User.inviteBang({ email: "valid@email.com", username: "first name" });
    expect(invitedUser.errors).toBeEmpty();
    expect(invitedUser.username).toEqual("first name");
    expect(invitedUser.isPersisted()).toBeTruthy();
  });

  it("should not validate other attributes when validate_on_invite is disabled", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = false;
    const invitedUser = await User.inviteBang({
      email: "valid@email.com",
      username: "a".repeat(50),
    });
    expect(invitedUser.errors).toBeEmpty();
    User.validateOnInvite = validateOnInvite;
  });

  it("should validate other attributes when validate_on_invite is enabled", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = true;
    const invitedUser = await User.inviteBang({
      email: "valid@email.com",
      username: "a".repeat(50),
    });
    expect(invitedUser.errors.get("username")).not.toHaveLength(0);
    User.validateOnInvite = validateOnInvite;
  });

  it("should not validate password when validate_on_invite is enabled", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = true;
    const invitedUser = await User.inviteBang({
      email: "valid@email.com",
      username: "a".repeat(50),
    });
    expect(invitedUser.errors).not.toBeEmpty();
    expect(invitedUser.errors.get("password")).toHaveLength(0);
    User.validateOnInvite = validateOnInvite;
  });

  it("should validate other attributes when validate_on_invite is enabled and email is not present", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = true;
    const invitedUser = await User.inviteBang({ email: "", username: "a".repeat(50) });
    expect(invitedUser.errors.get("email")).not.toHaveLength(0);
    expect(invitedUser.errors.get("username")).not.toHaveLength(0);
    User.validateOnInvite = validateOnInvite;
  });

  it("should not validate other attributes when validate_on_invite is disabled (for instance method)", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = false;
    const user = newUser({ email: "valid@email.com", username: "a".repeat(50) });
    await user.inviteBang(null, { validate: false });
    expect(user.errors).toBeEmpty();
    User.validateOnInvite = validateOnInvite;
  });

  it("should validate other attributes when validate_on_invite is disabled and validate option is enabled (for instance method)", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = false;
    const user = newUser({ email: "valid@email.com", username: "a".repeat(50) });
    await user.inviteBang(null, { validate: true });
    expect(user.errors.get("username")).not.toHaveLength(0);
    User.validateOnInvite = validateOnInvite;
  });

  it("should validate other attributes when validate_on_invite is enabled and validate option is disabled (for instance method)", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = true;
    const user = newUser({ email: "valid@email.com", username: "a".repeat(50) });
    await user.inviteBang();
    expect(user.errors.get("username")).not.toHaveLength(0);
    User.validateOnInvite = validateOnInvite;
  });

  it("should validate other attributes when validate_on_invite is enabled and validate option is disabled explicitly (for instance method)", async () => {
    const validateOnInvite = User.validateOnInvite;
    User.validateOnInvite = true;
    const user = newUser({ email: "valid@email.com", username: "a".repeat(50) });
    await user.inviteBang(null, { validate: false });
    expect(user.errors).toBeEmpty();
    User.validateOnInvite = validateOnInvite;
  });

  it("should return a record with errors if user was found by e-mail", async () => {
    const existingUser = new User({ email: "valid@email.com" });
    await existingUser.save({ validate: false });
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(existingUser).toEqualRuby(user);
    expect(user.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":taken" }]);
    const sameUser = await User.inviteBang({ email: "valid@email.com" });
    expect(existingUser).toEqualRuby(sameUser);
    expect(sameUser.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":taken" }]);
  });

  it("should not modify associations when an existing user cannot be invited", async () => {
    const existingUser = (await User.createBang({
      email: "existing@email.com",
      password: "123456789",
    })) as User;
    await User.inviteBang({ email: "invitee@email.com" }, existingUser);
    const sentInvitation = (await existingUser.sentInvitations.first()) as Invitation;

    const invitedUser = await User.inviteBang({ email: existingUser.email, sentInvitationIds: [] });

    expect(invitedUser.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":taken" }]);
    expect(await (await sentInvitation.reload()).invitedBy).toEqualRuby(existingUser);
  });

  it("should reject an invite key that matches multiple records", async () => {
    for (let i = 0; i < 2; i++) {
      await new User({ email: "duplicate@email.com" }).save({ validate: false });
    }

    await expect(User.inviteBang({ email: "duplicate@email.com" })).rejects.toThrow(
      DeviseInvitable.AmbiguousInviteKeyError,
    );
  });

  it("should return a record with errors if user with pending invitation was found by e-mail", async () => {
    const existingUser = await User.inviteBang({ email: "valid@email.com" });
    let user = await User.inviteBang({ email: "valid@email.com" });
    expect(existingUser).toEqualRuby(user);
    expect(user.errors.get("email")).toEqual([]);
    const resendInvitation = User.resendInvitation;
    try {
      User.resendInvitation = false;

      user = await User.inviteBang({ email: "valid@email.com" });
      expect(existingUser).toEqualRuby(user);
      expect(user.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":taken" }]);
    } finally {
      User.resendInvitation = resendInvitation;
    }
  });

  it("should not assign or validate other attributes if user was found by e-mail", async () => {
    const validateOnInvite = User.validateOnInvite;
    try {
      User.validateOnInvite = true;
      const existingUser = new User({ email: "valid@email.com" });
      await existingUser.save({ validate: false });
      const user = await User.inviteBang({ email: "valid@email.com", username: "a".repeat(50) });
      expect(existingUser).toEqualRuby(user);
      expect(user.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":taken" }]);
      expect(user.errors.get("username")).toHaveLength(0);
      expect(user.username).toBeNull();
    } finally {
      User.validateOnInvite = validateOnInvite;
    }
  });

  it("should return a new record with errors if e-mail is blank", async () => {
    const invitedUser = await User.inviteBang({ email: "" });
    expect(invitedUser.isNewRecord()).toBeTruthy();
    expect(invitedUser.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":blank" }]);
  });

  it("should return a new record with errors if e-mail is invalid", async () => {
    const invitedUser = await User.inviteBang({ email: "invalid_email" });
    expect(invitedUser.isNewRecord()).toBeTruthy();
    expect(invitedUser.errors.details.get(Symbol.for("email"))).toEqual([{ error: ":invalid" }]);
  });

  it("should set all attributes with errors if e-mail is invalid", async () => {
    const invitedUser = await User.inviteBang({
      email: "invalid_email.com",
      username: "first name",
    });
    expect(invitedUser.isNewRecord()).toBeTruthy();
    expect(invitedUser.username).toEqual("first name");
    expect(invitedUser.errors).not.toBeEmpty();
  });

  it("should find a user to set his password based on invitation_token", async () => {
    const user = newUser();
    await user.inviteBang();
    const invitedUser = await User.acceptInvitationBang({ invitationToken: Current.token });
    expect(user).toEqualRuby(invitedUser);
  });

  it("should return a new record with errors if no invitation_token is found", async () => {
    const invitedUser = await User.acceptInvitationBang({ invitationToken: "invalid_token" });
    expect(invitedUser.isNewRecord()).toBeTruthy();
    expect(invitedUser.errors.details.get(Symbol.for("invitationToken"))).toEqual([
      { error: ":invalid" },
    ]);
  });

  it("should return a new record with errors if invitation_token is blank", async () => {
    const invitedUser = await User.acceptInvitationBang({ invitationToken: "" });
    expect(invitedUser.isNewRecord()).toBeTruthy();
    expect(invitedUser.errors.details.get(Symbol.for("invitationToken"))).toEqual([
      { error: ":blank" },
    ]);
  });

  it("should return record with errors if invitation_token has expired", async () => {
    stubInviteFor(hours(10));
    const invitedUser = await User.inviteBang({ email: "valid@email.com" });
    await invitedUser.setInvitationSentAt(days(2).ago());
    await invitedUser.save({ validate: false });
    const user = await User.acceptInvitationBang({ invitationToken: Current.token });
    expect(invitedUser).toEqualRuby(user);
    expect(user.errors.details.get(Symbol.for("invitationToken"))).toEqual([{ error: ":invalid" }]);
  });

  it("should allow record modification using block", async () => {
    const invitedUser = await User.inviteBang(
      { email: "valid@email.com", username: "a".repeat(50) },
      null,
      {},
      (u) => {
        u.password = "123123";
        u.passwordConfirmation = "123123";
      },
    );
    expect((await invitedUser.reload()).password).toEqual("123123");
  });

  it("should set successfully user password given the new password and confirmation", async () => {
    const user = newUser({ password: null, passwordConfirmation: null });
    await user.inviteBang();

    await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "new_password",
      passwordConfirmation: "new_password",
    });
    await user.reload();

    expect(await user.isValidPassword("new_password")).toBeTruthy();
  });

  it("should return errors on other attributes even when password is valid", async () => {
    const user = newUser({ password: null, passwordConfirmation: null });
    await user.inviteBang();

    const invitedUser = await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "new_password",
      passwordConfirmation: "new_password",
      username: "a".repeat(50),
    });
    expect(invitedUser.errors.get("username")).not.toHaveLength(0);

    await user.reload();
    expect(await user.isValidPassword("new_password")).toBeFalsy();
  });

  it("should check if created by invitation", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(await user.isCreatedByInvite()).toBeTruthy();

    await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "new_password",
      passwordConfirmation: "new_password",
      username: "a",
    });
    await user.reload();
    expect(await user.isCreatedByInvite()).toBeTruthy();
  });

  it("should set other attributes on accepting invitation", async () => {
    const user = newUser({ password: null, passwordConfirmation: null });
    await user.inviteBang();

    const invitedUser = await User.acceptInvitationBang({
      invitationToken: Current.token,
      password: "new_password",
      passwordConfirmation: "new_password",
      username: "a",
    });
    expect(isBlank(invitedUser.errors.get("username"))).toBeTruthy();

    await user.reload();
    expect(user.username).toEqual("a");
    expect(await user.isValidPassword("new_password")).toBeTruthy();
  });

  it("should not confirm user on invite", async () => {
    const user = newUser();

    await user.inviteBang();

    expect(user.isConfirmed()).toBeFalsy();
  });

  it("user.has_invitations_left? test", async () => {
    const user = newUser();
    expect(user.invitationLimit).toBeNull();
    expect(await user.hasInvitationsLeft()).toBeTruthy();

    vi.spyOn(User, "invitationLimit", "get").mockReturnValue(2);
    expect(await user.hasInvitationsLeft()).toBeTruthy();

    user.invitation_limit = 0;
    expect(await user.save()).toBeTruthy();
    expect(await user.hasInvitationsLeft()).toBeFalsy();

    user.invitation_limit = 2;
    expect(await user.save()).toBeTruthy();
    expect(await user.hasInvitationsLeft()).toBeTruthy();
  });

  it("should not send an invitation if we want to skip the invitation", async () => {
    await assertNoDifference(deliveries, async () => {
      await User.inviteBang({
        email: "valid@email.com",
        username: "a".repeat(50),
        skipInvitation: true,
      });
    });
  });

  it("should not send an invitation if we want to skip the invitation with block", async () => {
    await assertNoDifference(deliveries, async () => {
      await User.inviteBang(
        { email: "valid@email.com", username: "a".repeat(50) },
        null,
        {},
        (u) => {
          u.skipInvitation = true;
        },
      );
    });
  });

  it("user.invite! should not send an invitation if we want to skip the invitation", async () => {
    const user = newUser();
    user.skipInvitation = true;
    await assertNoDifference(deliveries, async () => {
      await user.inviteBang();
    });
    expect(await user.invitationCreatedAt).toBeTruthy();
    expect(await user.invitationSentAt).toBeNull();
  });

  it("user.invite! should not send an invitation if we want to skip the invitation with block", async () => {
    const user = newUser();
    await assertNoDifference(deliveries, async () => {
      await user.inviteBang(null, {}, (u) => {
        u.skipInvitation = true;
      });
    });
    expect(await user.invitationCreatedAt).toBeTruthy();
    expect(await user.invitationSentAt).toBeNull();
  });

  it("user.invite! should not set the invited_by attribute if not passed", async () => {
    const user = newUser();
    await user.inviteBang();
    expect(await user.invitedBy).toBeNull();
  });

  it("user.invite! should set the invited_by attribute if passed", async () => {
    const user = newUser();
    const invitingUser = new User({ email: "valid@email.com" });
    await invitingUser.save({ validate: false });
    await user.inviteBang(invitingUser);
    expect(await user.invitedBy).toEqualRuby(invitingUser);
    expect(await user.invitedByType).toEqual(invitingUser.constructor.name);
  });

  it("user.accept_invitation! should trigger callbacks", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    assertCallbacksNotFired("afterInvitationAccepted", user);
    await user.acceptInvitationBang();
    assertCallbacksFired("afterInvitationAccepted", user);
  });

  it("user.accept_invitation! should not trigger callbacks if validation fails", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    assertCallbacksNotFired("afterInvitationAccepted", user);
    user.username = "a".repeat(50);
    await user.acceptInvitationBang();
    assertCallbacksNotFired("afterInvitationAccepted", user);
  });

  it("user.accept_invitation! should confirm user if confirmable", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    await user.acceptInvitationBang();

    expect(user.isConfirmed()).toBeTruthy();
    expect(user.isChanged).toBeFalsy();
  });

  it("user.accept_invitation! should not confirm user if validation fails", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    user.username = "a".repeat(50);
    await user.acceptInvitationBang();
    await user.reload();

    expect(user.isConfirmed()).toBeFalsy();
  });

  it("should not send password change notification when accepting invitation", async () => {
    const sendPasswordChangeNotification = User.sendPasswordChangeNotification;

    try {
      User.sendPasswordChangeNotification = true;

      const user = await User.inviteBang({ email: "valid@email.com" });

      await assertNoDifference(deliveries, async () => {
        user.password = user.passwordConfirmation = "123456789";
        await user.acceptInvitationBang();
      });
    } finally {
      User.sendPasswordChangeNotification = sendPasswordChangeNotification;
    }
  });

  it("user.invite! should downcase the class's case_insensitive_keys", async () => {
    const user = await User.inviteBang({ email: "UPPERCASE@email.com" });
    expect(user.email === "uppercase@email.com").toBeTruthy();
  });

  it("user.invite! should strip whitespace from the class's strip_whitespace_keys", async () => {
    const user = await User.inviteBang({ email: " valid@email.com ", active: true });
    expect(user.email === "valid@email.com").toBeTruthy();
    expect(user.active === true).toBeTruthy();
  });

  it("user.invite! should trigger callbacks", async () => {
    const user = new User({ email: "valid@email.com" });
    assertCallbacksNotFired("beforeInvitationCreated", user);
    assertCallbacksNotFired("afterInvitationCreated", user);
    await user.inviteBang();
    assertCallbacksFired("beforeInvitationCreated", user);
    assertCallbacksFired("afterInvitationCreated", user);
  });

  it("should pass validation before accept if field is required in post-invited instance", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    user.testingAcceptedOrNotInvited = true;
    await user.isValid();
    expect(user.errors).toBeEmpty();
  });

  it("should fail validation after accept if field is required in post-invited instance", async () => {
    let user = await User.inviteBang({ email: "valid@email.com" });
    user.testingAcceptedOrNotInvited = true;
    expect(await user.acceptInvitationBang()).toBeTruthy();
    user = (await User.where({ email: "valid@email.com" }).first()) as User;
    await user.isValid();
    expect(user.errors).not.toBeEmpty();
  });

  it("should pass validation after accept if field is required in post-invited instance", async () => {
    let user = await User.inviteBang({ email: "valid@email.com" });
    user.username = "test";
    user.testingAcceptedOrNotInvited = true;
    expect(await user.acceptInvitationBang()).toBeTruthy();
    user = (await User.where({ email: "valid@email.com" }).first()) as User;
    user.bio = "Test";
    await user.isValid();
    expect(user.errors).toBeEmpty();
  });

  it("should return instance with errors if invitation_token is nil", async () => {
    await User.create({
      email: "admin@test.com",
      password: "123456",
      passwordConfirmation: "123456",
    });
    const user = await User.acceptInvitationBang();
    expect(user.errors).not.toBeEmpty();
  });

  it("should count invited, created_by_invite, accepted and not accepted invitations", async () => {
    expect(await User.invitationNotAccepted().count()).toEqual(0);
    expect(await User.invitationAccepted().count()).toEqual(0);
    expect(await User.createdByInvite().count()).toEqual(0);

    await User.inviteBang({ email: "invalid@email.com" });
    await User.inviteBang({ email: "another_invalid@email.com" });
    const user = await User.inviteBang({ email: "valid@email.com" });

    expect(await User.invitationNotAccepted().count()).toEqual(3);
    expect(await User.invitationAccepted().count()).toEqual(0);
    expect(await User.createdByInvite().count()).toEqual(3);

    await user.acceptInvitationBang();
    expect(await User.invitationNotAccepted().count()).toEqual(2);
    expect(await User.invitationAccepted().count()).toEqual(1);
    expect(await User.createdByInvite().count()).toEqual(3);
  });

  it("invitation scopes do not use distinct with json columns", async () => {
    await User.loadSchema();
    expect(User.typeForAttribute("options").type()).toEqual("json");

    for (const scope of [
      "createdByInvite",
      "invitationNotAccepted",
      "invitationAccepted",
    ] as const) {
      expect(User[scope]().toSql()).not.toMatch(/\bSELECT\s+DISTINCT\b/i);
    }
  });

  it("should preserve return values of Devise::Recoverable#reset_password", async () => {
    const user = newUser();
    const retval = await user.resetPassword("anewpassword", "anewpassword");
    expect(retval).toEqual(true);
  });

  it("should set initial password with variety of characters", async () => {
    const PASSWORD_FORMAT = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[^\p{L}\p{N}])/u;
    vi.spyOn(User, "inviteKey", "get").mockReturnValue({ password: PASSWORD_FORMAT });
    vi.spyOn(Devise, "friendlyToken").mockReturnValue("onlylowercaseletters");
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(user.isPersisted()).toBeTruthy();
    expect(user.errors.isEmpty()).toBeTruthy();
  });

  it("should set initial password following Devise.password_length", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    expect(user.errors).toBeEmpty();
    expect(user.password!.length).toEqual(Devise.passwordLength.last());
  });

  it("should set initial passsword using :validatable with custom password_length", async () => {
    const user = await Validatable.inviteBang({ email: "valid@email.com" });
    expect(user.errors).toBeEmpty();
    expect(user.password!.length).toEqual(Validatable.passwordLength.last());
  });
});

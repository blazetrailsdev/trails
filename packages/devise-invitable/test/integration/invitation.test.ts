import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Devise } from "../../lib/index.js";
import type { RouteHelpers } from "../integration-tests-helper.js";
import "../integration-tests-helper.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { teardown } from "../support/teardown.js";
import { Admin } from "../trails-app/app/models/admin.js";
import { Current, User } from "../trails-app/app/models/user.js";

describe("InvitationTest", () => {
  useTransactionalTests();

  let t: IntegrationTest & RouteHelpers;

  beforeEach(async ({ task }) => {
    t = new IntegrationTest(task.name) as typeof t;
    await t.beforeSetup();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardown(t);
  });

  const userCount = () => User.count() as Promise<number>;

  async function sendInvitation(
    url: string = t.newUserInvitationPath(),
    block?: () => void,
  ): Promise<void> {
    await t.visit(url);

    t.fillIn("user_email", "user@test.com");
    block?.();
    await t.clickButton("Send an invitation");
  }

  async function setPassword(
    options: { visit?: boolean; invitationToken?: unknown; button?: string } = {},
    block?: () => void,
  ): Promise<void> {
    if (options.visit !== false) {
      await t.visit(t.acceptUserInvitationPath({ invitationToken: options.invitationToken }));
    }

    t.fillIn("user_password", "987654321");
    t.fillIn("user_passwordConfirmation", "987654321");
    block?.();
    await t.clickButton(options.button ?? "Set my password");
  }

  const invitationSent = () =>
    t.isHasCss("p#notice", { text: "An invitation email has been sent to user@test.com." });

  const createAdmin = () =>
    Admin.create({
      email: "admin@test.com",
      password: "123456",
      passwordConfirmation: "123456",
    }) as Promise<Admin>;

  it("not authenticated user should be able to send a free invitation", async () => {
    await sendInvitation(t.newFreeInvitationPath());
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
  });

  it("not authenticated user should not be able to send an invitation", async () => {
    await t.get(t.newUserInvitationPath());
    t.assertRedirectedTo(t.newUserSessionPath());
  });

  it("authenticated user should be able to send an invitation", async () => {
    await t.signInAsUser();

    await sendInvitation();
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
  });

  it("authenticated user with existing email should receive an error message", async () => {
    const user = await t.createFullUser();
    await t.signInAsUser(user);
    await sendInvitation(undefined, () => {
      t.fillIn("user_email", user.email!);
    });

    expect(t.currentPath).toEqual(t.userInvitationPath());
    expect(t.isHasCss(`input[type=text][value='${user.email}']`)).toBeTruthy();
    expect(
      t.isHasCss("#error_explanation li", { text: "Email has already been taken" }),
    ).toBeTruthy();
  });

  it("authenticated user should not be able to visit edit invitation page", async () => {
    await t.signInAsUser();

    await t.visit(t.acceptUserInvitationPath());

    expect(t.currentPath).toEqual(t.rootPath());
  });

  it("invited user without password should not be able to sign in", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    user.password = "test";
    await t.signInAsUser(user);

    expect(t.currentPath).toEqual(t.newUserSessionPath());
    expect(
      t.isHasCss("p#alert", {
        text: "You have a pending invitation, accept it to finish creating your account.",
      }),
    ).toBeTruthy();
  });

  it("invited user with password should not be able to sign in", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    user.password = "987654321";
    await user.save();
    await t.signInAsUser(user);

    expect(t.currentPath).toEqual(t.newUserSessionPath());
    expect(
      t.isHasCss("p#alert", {
        text: "You have a pending invitation, accept it to finish creating your account.",
      }),
    ).toBeTruthy();
  });

  it("not authenticated user with invalid invitation token should not be able to set his password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    await user.acceptInvitationBang();
    await t.visit(t.acceptUserInvitationPath({ invitationToken: "invalid_token" }));

    expect(t.currentPath).toEqual(t.rootPath());
    expect(
      t.isHasCss("p#alert", { text: "The invitation token provided is not valid!" }),
    ).toBeTruthy();
  });

  it("not authenticated user with valid invitation token but invalid password should not be able to set his password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    await setPassword({ invitationToken: Current.token }, () => {
      t.fillIn("Password confirmation", "other_password");
    });
    expect(t.currentPath).toEqual(t.userInvitationPath());
    expect(
      t.isHasCss("#error_explanation li", { text: /Password .*doesn['’]t match/ }),
    ).toBeTruthy();
    expect(!user.isConfirmed()).toBeTruthy();
  });

  it("not authenticated user with valid data should be able to change his password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    await setPassword({ invitationToken: Current.token });

    expect(t.currentPath).toEqual(t.rootPath());
    expect(
      t.isHasCss("p#notice", {
        text: "Your password was set successfully. You are now signed in.",
      }),
    ).toBeTruthy();
    expect(await (await user.reload()).isValidPassword("987654321")).toBeTruthy();
    expect(user.isConfirmed()).toBeTruthy();
  });

  it("after entering invalid data user should still be able to set his password", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    await setPassword({ invitationToken: Current.token }, () => {
      t.fillIn("Password confirmation", "other_password");
    });
    expect(t.currentPath).toEqual(t.userInvitationPath());
    expect(t.isHasCss("#error_explanation")).toBeTruthy();

    await setPassword({ visit: false });
    expect(
      t.isHasCss("p#notice", {
        text: "Your password was set successfully. You are now signed in.",
      }),
    ).toBeTruthy();
    expect(await (await user.reload()).isValidPassword("987654321")).toBeTruthy();
  });

  it("sign in user automatically after setting it's password if config.allow_insecure_sign_in_after_accept is true", async () => {
    const originalOptionValue = Devise.allowInsecureSignInAfterAccept;
    Devise.allowInsecureSignInAfterAccept = true;

    await User.inviteBang({ email: "valid@email.com" });
    await setPassword({ invitationToken: Current.token });

    expect(t.currentPath).toEqual(t.rootPath());
    Devise.allowInsecureSignInAfterAccept = originalOptionValue;
  });

  it("does not sign in user automatically after setting it's password if config.allow_insecure_sign_in_after_accept is false", async () => {
    const originalOptionValue = Devise.allowInsecureSignInAfterAccept;
    Devise.allowInsecureSignInAfterAccept = false;

    await User.inviteBang({ email: "valid@email.com" });
    await setPassword({ invitationToken: Current.token });

    expect(t.currentPath).toEqual(t.newUserSessionPath());
    Devise.allowInsecureSignInAfterAccept = originalOptionValue;
  });

  it("does not sign in an already provisioned user when accepting another invitation", async () => {
    const originalCreateResource = User.createResourceOnInvitation;
    const originalSupersede = User.supersedeOtherInvitationsOnAccept;
    try {
      User.createResourceOnInvitation = false;
      User.supersedeOtherInvitationsOnAccept = false;

      const firstInvited = await User.inviteBang({ email: "valid@email.com" });
      const firstToken = firstInvited.rawInvitationToken;
      const secondInvited = await User.inviteBang({ email: "valid@email.com" });
      const secondToken = secondInvited.rawInvitationToken;
      const user = await User.acceptInvitationBang({
        invitationToken: firstToken,
        password: "123456789",
        passwordConfirmation: "123456789",
      });

      await setPassword({ invitationToken: secondToken });

      expect(t.currentPath).toEqual(t.newUserSessionPath());
      expect(await (await user.reload()).isValidPassword("123456789")).toBeTruthy();
      expect(await user.isValidPassword("987654321")).toBeFalsy();
    } finally {
      User.createResourceOnInvitation = originalCreateResource;
      User.supersedeOtherInvitationsOnAccept = originalSupersede;
    }
  });

  it("clear token and set invitation_accepted_at after recover password instead of accept_invitation", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });

    await t.visit(t.newUserPasswordPath());
    t.fillIn("user_email", "valid@email.com");
    await t.submitForm(t.doc.querySelector<HTMLInputElement>('input[type="submit"]')!);

    await t.visit(t.editUserPasswordPath({ reset_password_token: Current.token }));
    await setPassword({ visit: false, button: "Change my password" });

    await user.reload();
    expect(await user.invitationToken).toBeNull();
    expect(await user.invitationAcceptedAt).toBeTruthy();
  });

  it("user with invites left should be able to send an invitation", async () => {
    vi.spyOn(User, "invitationLimit", "get").mockReturnValue(1);

    let user = await t.createFullUser();
    user.invitation_limit = 1;
    await user.saveBang();
    await t.signInAsUser(user);

    await assertDifference(userCount, async () => {
      await sendInvitation();
    });
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
    user = (await User.find(user.id)) as User;
    expect(!(await user.hasInvitationsLeft())).toBeTruthy();
  });

  it("user with no invites left should not be able to send an invitation", async () => {
    vi.spyOn(User, "invitationLimit", "get").mockReturnValue(1);

    const user = await t.createFullUser();
    user.invitation_limit = 0;
    await user.saveBang();
    await t.signInAsUser(user);

    await assertNoDifference(userCount, async () => {
      await sendInvitation();
    });
    expect(t.currentPath).toEqual(t.userInvitationPath());
    expect(t.isHasCss("p#alert", { text: "No invitations remaining" })).toBeTruthy();
  });

  it("user with nil invitation_limit should default to User.invitation_limit", async () => {
    vi.spyOn(User, "invitationLimit", "get").mockReturnValue(3);

    let user = await t.createFullUser();
    expect(user.get("invitation_limit")).toBeNull();
    expect(user.invitationLimit).toEqual(3);
    await t.signInAsUser(user);

    await sendInvitation();
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
    user = (await User.find(user.id)) as User;
    expect(user.invitationLimit).toEqual(2);
  });

  it("should decrement invitation limit for each invitation record", async () => {
    vi.spyOn(User, "invitationLimit", "get").mockReturnValue(3);

    let user = await t.createFullUser();
    expect(user.get("invitation_limit")).toBeNull();
    expect(user.invitationLimit).toEqual(3);
    await t.signInAsUser(user);

    await sendInvitation();
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
    user = (await User.find(user.id)) as User;
    expect(user.invitationLimit).toEqual(2);

    await sendInvitation();
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
    user = (await User.find(user.id)) as User;
    expect(user.invitationLimit).toEqual(1);
  });

  it("invited_by should be set when user invites someone", async () => {
    const user = await t.createFullUser();
    await t.signInAsUser(user);
    await sendInvitation();

    const invitedUser = (await User.where({ email: "user@test.com" }).first()) as User;
    expect(invitedUser).toBeTruthy();
    expect(await invitedUser.invitedBy).toEqualRuby(user);
  });

  it("authenticated user should not be able to send an admin invitation", async () => {
    await t.signInAsUser();

    await t.get(t.newAdminPath());
    t.assertRedirectedTo(t.newAdminSessionPath());
  });

  it("custom inviter authentication can redirect without rendering twice", async () => {
    await t.signInAsUser();

    await t.get(t.newRestrictedInvitationPath());

    t.assertRedirectedTo(t.rootPath());
    expect((await t.flash()).get("alert")).toEqual("You are not authorized to access this page");
  });

  it("boolean inviter authentication uses the signed in resource as inviter", async () => {
    const inviter = (await User.createBang({
      email: "boolean-inviter@example.com",
      password: "123456",
      passwordConfirmation: "123456",
    })) as User;

    await t.post(t.booleanInviterInvitationPath(), {
      params: { user: { email: "boolean-invitee@example.com" } },
    });

    const invitee = (await User.findByBang({ email: "boolean-invitee@example.com" })) as User;
    expect(await invitee.invitedBy).toEqualRuby(inviter);
  });

  it("authenticated admin should be able to send an admin invitation", async () => {
    const admin = await createAdmin();
    await t.signInAsUser(admin);

    await sendInvitation(t.newAdminPath());
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
  });

  it("authenticated admin should be redirected to own page after send a free invitation", async () => {
    const admin = await createAdmin();
    await t.signInAsUser(admin);

    await sendInvitation(t.newFreeInvitationPath());
    expect(t.currentPath).toEqual(t.rootPath());
    expect(invitationSent()).toBeTruthy();
  });
});

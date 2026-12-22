import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { TestCase } from "@blazetrails/actionpack/testing";
import { isPresent } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { ControllerHelpers } from "@blazetrails/devise/test/controller-helpers";
import { include } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RegistrationsController } from "../../lib/app/controllers/devise-invitable/registrations-controller.js";
import { Devise } from "../../lib/index.js";
import { Invitation } from "../../lib/invitation.js";
import { newUser } from "../model-tests-helper.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { teardown } from "../support/teardown.js";
import { Admin } from "../trails-app/app/models/admin.js";
import { User } from "../trails-app/app/models/user.js";

type Helpers = {
  signIn(resource: unknown): Promise<void>;
  signOut(resource: unknown): Promise<void>;
};

const deliveries = () => ActionMailer.Base.deliveries.length;

const findUser = async (email: string) => (await User.where({ email }).first()) as User;
const findAdmin = async (email: string) => (await Admin.where({ email }).first()) as Admin;

describe("DeviseInvitable::RegistrationsControllerTest", () => {
  useTransactionalTests();

  class RegistrationsControllerTest extends TestCase {
    static {
      this.tests(RegistrationsController);
      include(this, ControllerHelpers);
    }
  }

  let tc: RegistrationsControllerTest & Helpers;
  let issuer: User;

  beforeEach(async ({ task }) => {
    await User.loadSchema();
    tc = new RegistrationsControllerTest(task.name) as typeof tc;
    await tc.beforeSetup();

    issuer = newUser();
    await issuer.isValid();
    expect(await issuer.isValid(), "starting with a valid user record").toBeTruthy();

    tc.request.env["devise.mapping"] = Devise.mappings.user;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("invited users may still sign up directly by themselves", async () => {
    await tc.signIn(issuer);
    const inviteeEmail = "invitee@example.org";

    await User.inviteBang({ email: inviteeEmail }, null, {}, async (u) => {
      u.skipInvitation = true;
      await u.setInvitedBy(issuer);
    });
    await tc.signOut(issuer);

    let invitee = await findUser(inviteeEmail);
    const invitation = (await invitee.currentInvitation)!;
    expect(await invitee.invitationAcceptedAt).toBeNull();
    expect(await invitee.invitationToken).not.toBeNull();
    expect(!invitee.isConfirmed()).toBeTruthy();

    await assertDifference(deliveries, async () => {
      await tc.post("create", {
        params: { user: { email: inviteeEmail, password: "1password", bio: "." } },
      });
    });

    invitee = await findUser(inviteeEmail);

    await assertDifference(deliveries, 0, async () => {
      invitee.bio = "I am a robot";
      await invitee.saveBang();
      invitee.bio = "I am a human";
      await invitee.saveBang();
    });

    expect(isPresent(invitee.encrypted_password)).toBeTruthy();
    expect(await invitee.invitationAcceptedAt).toBeNull();
    expect(await invitee.invitationToken).toBeNull();
    expect((await invitation.reload()).superseded_reason).toEqual("registered");
    expect(await invitation.invitedBy).toEqualRuby(issuer);
    expect(await invitee.isInvitationPending()).toBeFalsy();
    expect(isPresent(invitee.confirmation_token)).toBeTruthy();
    expect(!invitee.isConfirmed()).toBeTruthy();
  });

  it("non-invited users may still sign up directly by themselves", async () => {
    const registerEmail = "invitee@example.org";
    await assertDifference(deliveries, async () => {
      await tc.post("create", {
        params: { user: { email: registerEmail, password: "1password", bio: "." } },
      });
    });
    const controller = tc.controller as unknown as { currentUser(): Promise<User | null> };
    expect(await controller.currentUser()).toBeNull();

    const user = await findUser(registerEmail);

    await assertNoDifference(deliveries, async () => {
      user.bio = "I am a robot";
      await user.saveBang();
      user.bio = "I am a human";
      await user.saveBang();
    });

    expect(isPresent(user.encrypted_password)).toBeTruthy();
    expect(await user.invitationAcceptedAt).toBeNull();
    expect(await user.invitationToken).toBeNull();
    expect(await user.invitedBy).toBeNull();
    expect(isPresent(user.confirmation_token)).toBeTruthy();
    expect(!user.isConfirmed()).toBeTruthy();
  });

  it("registration supersedes invitations when placeholders are disabled", async () => {
    try {
      User.createResourceOnInvitation = false;
      const inviteeEmail = "deferred@example.org";
      await User.inviteBang({ email: inviteeEmail });
      const invitation = (await Invitation.first()) as Invitation;

      expect(await findUser(inviteeEmail)).toBeNull();

      await tc.post("create", {
        params: { user: { email: inviteeEmail, password: "1password", bio: "." } },
      });

      const invitee = (await User.findByBang({ email: inviteeEmail })) as User;
      expect(await (await invitation.reload()).invitable).toEqualRuby(invitee);
      expect(invitation.superseded_reason).toEqual("registered");
      expect(invitation.invitation_accepted_at).toBeNull();
      expect(await invitee.isInvitationPending()).toBeFalsy();
    } finally {
      User.createResourceOnInvitation = true;
    }
  });

  it("not invitable resources can register", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.admin;
    const inviteeEmail = "invitee@example.org";

    expect(await findAdmin(inviteeEmail)).toBeNull();

    await tc.post("create", { params: { admin: { email: inviteeEmail, password: "1password" } } });

    const invitee = await findAdmin(inviteeEmail);
    expect(isPresent(invitee.encrypted_password)).toBeTruthy();
  });

  it("not invitable resources are not logged in after sign up again", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.admin;
    const inviteeEmail = "invitee@example.org";

    await tc.post("create", { params: { admin: { email: inviteeEmail, password: "1password" } } });
    tc.assertResponse(302);

    const invitee = await findAdmin(inviteeEmail);
    expect(isPresent(invitee.encrypted_password)).toBeTruthy();

    await tc.signOut(invitee);
    await tc.post("create", { params: { admin: { email: inviteeEmail, password: "2password" } } });
    tc.assertResponse(200);
    expect((await findAdmin(inviteeEmail)).encrypted_password).toEqual(invitee.encrypted_password);
    const controller = tc.controller as unknown as { resource: Admin | (() => Admin) };
    const resource =
      typeof controller.resource === "function" ? controller.resource() : controller.resource;
    expect(isPresent(resource.errors)).toBeTruthy();
  });

  it("missing params on a create should not cause an error", async () => {
    await expect(tc.post("create")).resolves.not.toThrow();
  });
});

import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { assertNoQueries } from "@blazetrails/activerecord/testing/query-assertions";
import { days, stringifyKeys } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { Time } from "@blazetrails/date";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AcceptanceToken,
  Devise,
  InvitationDataTooLargeError,
  ResourceAttributesRequirePlaceholderError,
} from "../../lib/index.js";
import { Invitation } from "../../lib/invitation.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { Admin } from "../trails-app/app/models/admin.js";
import { Current, User } from "../trails-app/app/models/user.js";

const deliveries = () => ActionMailer.Base.deliveries.length;

const find = async (id: unknown) => (await Invitation.find(id)) as Invitation;
const first = async () => (await Invitation.order({ id: "asc" }).first()) as Invitation;
const last = async () => (await Invitation.order({ id: "asc" }).last()) as Invitation;

const createUser = (email: string) =>
  User.createBang({ email, password: "123456789" }) as Promise<User>;

describe("SeparateInvitationsTest", () => {
  useTransactionalTests();

  let createResourceOnInvitation: boolean;
  let storeInviteKeysUntilDelivery: boolean;
  let supersedeOtherInvitationsOnAccept: boolean;

  beforeEach(async () => {
    createResourceOnInvitation = User.createResourceOnInvitation;
    storeInviteKeysUntilDelivery = User.storeInviteKeysUntilDelivery;
    supersedeOtherInvitationsOnAccept = User.supersedeOtherInvitationsOnAccept;
    await Invitation.deleteAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    User.createResourceOnInvitation = createResourceOnInvitation;
    User.storeInviteKeysUntilDelivery = storeInviteKeysUntilDelivery;
    User.supersedeOtherInvitationsOnAccept = supersedeOtherInvitationsOnAccept;
  });

  it("an invitation can be persisted without creating a resource", async () => {
    User.createResourceOnInvitation = false;
    const registered = await createUser("registered@example.com");

    const invited = await User.inviteBang({ email: "deferred@example.com" });
    const invitation = (await Invitation.first()) as Invitation;

    expect(invited.isNewRecord()).toBeTruthy();
    expect(await User.where({ email: "deferred@example.com" }).count()).toEqual(0);
    expect(invitation.invite_key).toBeEmpty();
    const payload = AcceptanceToken.decode(invited.rawInvitationToken!)!;
    expect(stringifyKeys(payload.inviteKey!)).toEqual({ email: "deferred@example.com" });
    expect(invitation.invitable_id).toBeNull();
    expect(invitation.resource_created_at).toBeNull();
    expect(await User.noActiveInvitation().pluck("id")).toContainEqual(registered.id);
  });

  it("an unsent resource-less invitation can be delivered later", async () => {
    User.createResourceOnInvitation = false;
    User.storeInviteKeysUntilDelivery = true;
    vi.spyOn(User, "inviteFor", "get").mockReturnValue(days(1));

    const invited = await User.inviteBang({ email: "deferred@example.com", skipInvitation: true });
    const invitation = await find((await invited.currentInvitation)!.id);
    await invitation.updateBang({ invitation_created_at: days(2).ago() });

    expect(invitation.invitation_sent_at).toBeNull();
    expect(stringifyKeys(invitation.invite_key)).toEqual({ email: "deferred@example.com" });
    await assertDifference(deliveries, async () => {
      await (await invitation.reload()).deliver();
    });

    expect((await invitation.reload()).invitation_sent_at).toBeTruthy();
    expect(invitation.invite_key).toBeEmpty();
    expect(invitation.isInvitationPeriodValid(days(1))).toBeTruthy();
    expect(Array.from(ActionMailer.Base.deliveries.at(-1)!.to() as string[])).toEqual([
      "deferred@example.com",
    ]);

    await assertNoDifference(deliveries, async () => {
      await invitation.deliver();
    });
  });

  it("invitation token uniqueness is checked against the invitations store", async () => {
    User.createResourceOnInvitation = false;
    vi.spyOn(Devise, "friendlyToken")
      .mockReturnValueOnce("taken-token")
      .mockReturnValueOnce("taken-token")
      .mockReturnValue("free-token");

    await User.inviteBang({ email: "first@example.com" });
    await User.inviteBang({ email: "second@example.com" });

    const tokens = (await Invitation.all().toArray()).map(
      (invitation) => invitation.invitation_token,
    );
    const generator = Devise.tokenGenerator as {
      digest(klass: unknown, column: string, value: string): string;
    };
    expect(tokens.sort()).toEqual(
      [
        generator.digest(User, "invitation_token", "taken-token"),
        generator.digest(User, "invitation_token", "free-token"),
      ].sort(),
    );
  });

  it("a failed later delivery remains unsent and can be retried", async () => {
    User.createResourceOnInvitation = false;
    User.storeInviteKeysUntilDelivery = true;
    const invited = await User.inviteBang({ email: "retry@example.com", skipInvitation: true });
    const invitation = await find((await invited.currentInvitation)!.id);
    vi.spyOn(User.prototype, "sendDeviseNotification").mockRejectedValue(
      new RuntimeError("delivery failed"),
    );

    await expect(invitation.deliver()).rejects.toThrow(RuntimeError);
    expect((await invitation.reload()).invitation_sent_at).toBeNull();
    expect(stringifyKeys(invitation.invite_key)).toEqual({ email: "retry@example.com" });
  });

  it("the sent timestamp is available while rendering but saved after delivery", async () => {
    User.createResourceOnInvitation = false;
    User.storeInviteKeysUntilDelivery = true;
    const invited = await User.inviteBang({ email: "timestamp@example.com", skipInvitation: true });
    const invitation = await find((await invited.currentInvitation)!.id);

    vi.spyOn(User.prototype, "sendDeviseNotification").mockImplementation(async () => {
      expect(invitation.invitation_sent_at).toBeTruthy();
      expect((await find(invitation.id)).invitation_sent_at).toBeNull();
      return "delivery";
    });

    expect(await invitation.deliver()).toEqual("delivery");
    expect((await invitation.reload()).invitation_sent_at).toBeTruthy();
  });

  it("accepting one of multiple invitations creates the resource and supersedes the others", async () => {
    User.createResourceOnInvitation = false;
    const firstInviter = await createUser("first@example.com");
    const secondInviter = await createUser("second@example.com");

    await User.inviteBang({ email: "multiple@example.com" }, firstInviter);
    const firstInvitation = await first();
    await User.inviteBang({ email: "multiple@example.com" }, secondInviter);
    const acceptedToken = Current.token;

    const user = await User.acceptInvitationBang({
      invitationToken: acceptedToken,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect(user.isPersisted()).toBeTruthy();
    expect(await user.isInvitationPending()).toBeFalsy();
    expect(await Invitation.accepted().where({ invitable: user }).isExists()).toBeTruthy();
    expect((await firstInvitation.reload()).superseded_reason).toEqual("accepted_other_invitation");
    expect(await firstInvitation.invitedBy).toEqualRuby(firstInviter);
    const accepted = await Invitation.accepted().findByBang({ invitable: user });
    expect(await accepted.invitedBy).toEqualRuby(secondInviter);
    expect(await firstInvitation.invitable).toEqualRuby(user);
  });

  it("multiple invitations can be accepted independently without changing the password", async () => {
    User.createResourceOnInvitation = false;
    User.supersedeOtherInvitationsOnAccept = false;

    const firstInvited = await User.inviteBang({ email: "multiple@example.com" }, null, {
      invitationData: { organization_id: 1 },
    });
    const firstToken = firstInvited.rawInvitationToken;
    const firstInvitation = await last();
    const secondInvited = await User.inviteBang({ email: "multiple@example.com" }, null, {
      invitationData: { organization_id: 2 },
    });
    const secondToken = secondInvited.rawInvitationToken;
    const second = await last();

    const user = await User.acceptInvitationBang({
      invitationToken: firstToken,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect((await firstInvitation.reload()).isProvisioning()).toBeTruthy();
    expect(firstInvitation.isPending()).toBeFalsy();
    expect((await second.reload()).isPending()).toBeTruthy();
    expect(await second.invitable).toEqualRuby(user);
    expect(second.superseded_at).toBeNull();
    expect(second.invitation_token).not.toBeNull();

    const foundUser = (await User.findByInvitationToken(secondToken, true)) as unknown as User;
    expect(stringifyKeys((await foundUser.currentInvitation)!.invitationData!)).toEqual({
      organization_id: 2,
    });
    const encryptedPassword = user.encrypted_password;

    const acceptedAgain = await User.acceptInvitationBang({
      invitationToken: secondToken,
      password: "different-password",
      passwordConfirmation: "different-password",
    });

    expect(acceptedAgain).toEqualRuby(user);
    expect((await acceptedAgain.reload()).encrypted_password).toEqual(encryptedPassword);
    expect(await acceptedAgain.isValidPassword("123456789")).toBeTruthy();
    expect(await acceptedAgain.isValidPassword("different-password")).toBeFalsy();
    expect((await second.reload()).isPending()).toBeFalsy();
    expect(second.resource_created_at).toBeNull();
  });

  it("accepting a later placeholder invitation transfers provisioning to it", async () => {
    User.createResourceOnInvitation = true;
    User.supersedeOtherInvitationsOnAccept = false;

    const user = await User.inviteBang({ email: "placeholder@example.com" });
    const firstInvitation = (await user.currentInvitation)!;
    await User.inviteBang({ email: "placeholder@example.com" });
    const second = await last();
    const secondToken = Current.token;

    const acceptedUser = await User.acceptInvitationBang({
      invitationToken: secondToken,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect(await acceptedUser.isInvitationPending()).toBeFalsy();
    expect((await second.reload()).isProvisioning()).toBeTruthy();
    expect(second.isPending()).toBeFalsy();
    expect((await firstInvitation.reload()).isPending()).toBeTruthy();
    expect(firstInvitation.isProvisioning()).toBeFalsy();
    expect(await firstInvitation.invitable).toEqualRuby(acceptedUser);
  });

  it("invitation data is encrypted into the acceptance token but not persisted", async () => {
    User.createResourceOnInvitation = false;

    const invited = await User.inviteBang({ email: "context@example.com" }, null, {
      invitationData: { organization_id: 42, role: "member" },
    });
    const invitation = (await invited.currentInvitation)!;
    const expectedData = { organization_id: 42, role: "member" };

    expect(stringifyKeys(invited.invitationDataBeforeCreation!)).toEqual(expectedData);
    expect((await find(invitation.id)).invitationData).toBeNull();

    const foundUser = (await User.findByInvitationToken(
      invited.rawInvitationToken,
      true,
    )) as unknown as User;

    expect(stringifyKeys((await foundUser.currentInvitation)!.invitationData!)).toEqual(
      expectedData,
    );

    const acceptedUser = await User.acceptInvitationBang({
      invitationToken: invited.rawInvitationToken,
      password: "123456789",
      passwordConfirmation: "123456789",
    });

    expect(stringifyKeys(acceptedUser.invitationDataAfterAcceptance!)).toEqual(expectedData);
  });

  it("invitation data has a bounded serialized size", async () => {
    const invited = User.inviteBang({ email: "context@example.com" }, null, {
      invitationData: { value: "x".repeat(1_024) },
    });

    await expect(invited).rejects.toThrow(InvitationDataTooLargeError);
    const error = await invited.catch((e: unknown) => e as Error);
    expect((error as Error).message).toContain("1024 serialized bytes");
    expect(await Invitation.count()).toEqual(0);
  });

  it("resending stages the new inviter without changing the previous invitation", async () => {
    User.createResourceOnInvitation = true;
    const firstInviter = await createUser("first@example.com");
    const secondInviter = await createUser("second@example.com");

    await User.inviteBang({ email: "multiple@example.com" }, firstInviter);
    const firstInvitation = await first();

    await User.inviteBang(
      { email: "multiple@example.com" },
      secondInviter,
      {},
      async (invitable) => {
        expect(await invitable.invitedBy).toEqualRuby(secondInviter);
        expect(invitable.invitedByForNextInvitation).toEqualRuby(secondInviter);
      },
    );

    expect(await (await firstInvitation.reload()).invitedBy).toEqualRuby(firstInviter);
    expect(await (await last()).invitedBy).toEqualRuby(secondInviter);
  });

  it("an inviter exposes its sent invitations", async () => {
    const inviter = (await Admin.createBang({
      email: "admin@example.com",
      password: "123456789",
    })) as Admin;

    await User.inviteBang({ email: "invited@example.com" }, inviter);

    expect(await inviter.sentInvitations.toArray()).toEqualRuby([await last()]);
  });

  it("deleting an inviter preserves sent invitations", async () => {
    const inviter = (await Admin.createBang({
      email: "admin@example.com",
      password: "123456789",
    })) as Admin;
    await User.inviteBang({ email: "invited@example.com" }, inviter);
    const invitation = await last();

    await inviter.destroyBang();

    expect((await invitation.reload()).isPersisted()).toBeTruthy();
    expect(await invitation.invitedBy).toBeNull();
  });

  it("a placeholder is inactive until an invitation is accepted", async () => {
    User.createResourceOnInvitation = true;

    const user = await User.inviteBang({ email: "placeholder@example.com" });
    await user.updateBang({ confirmed_at: Time.now().utc() });
    await user.pendingInvitations.toArray();

    expect(await user.isInvitationPending()).toBeTruthy();
    expect(await user.isActiveForAuthentication()).toBeFalsy();
    expect(await user.isValidPassword("unknown")).toBeNull();

    user.password = user.passwordConfirmation = "123456789";
    expect(await user.acceptInvitationBang()).toBeTruthy();
    expect(await (await user.reload()).isInvitationPending()).toBeFalsy();
    expect(await user.isActiveForAuthentication()).toBeTruthy();
  });

  it("invitation pending uses preloaded invitations", async () => {
    const pendingUser = await User.inviteBang({ email: "pending@example.com" });
    const activeUser = await createUser("active@example.com");
    await Invitation.createBang({
      invitable: activeUser,
      invitation_accepted_at: Time.now().utc(),
      resource_created_at: Time.now().utc(),
      invite_key: { email: activeUser.email },
    });
    const users = new Map(
      (await User.includes("pendingInvitations").toArray()).map((user) => [user.email, user]),
    );

    for (const user of users.values()) {
      expect(user.pendingInvitations.isLoaded).toBeTruthy();
    }
    await assertNoQueries(async () => {
      const pending = users.get(pendingUser.email)!;
      const active = users.get(activeUser.email)!;
      expect(await pending.pendingInvitations.size()).toEqual(1);
      expect(await active.pendingInvitations.toArray()).toHaveLength(0);
      expect(await pending.isInvitationPending()).toBeTruthy();
      expect(await active.isInvitationPending()).toBeFalsy();
    });
  });

  it("resource attributes raise when placeholder creation is disabled", async () => {
    User.createResourceOnInvitation = false;

    const invited = User.inviteBang({
      email: "attributes@example.com",
      username: "invited",
    });

    await expect(invited).rejects.toThrow(ResourceAttributesRequirePlaceholderError);
    const error = await invited.catch((e: unknown) => e as Error);
    expect((error as Error).message).toContain("username");
    expect((error as Error).message).toContain("create_resource_on_invitation is disabled");
    expect(await Invitation.count()).toEqual(0);
  });

  it("resource attributes assigned by a block raise when placeholder creation is disabled", async () => {
    User.createResourceOnInvitation = false;

    const invited = User.inviteBang({ email: "attributes@example.com" }, null, {}, (invitable) => {
      invitable.username = "invited";
    });

    await expect(invited).rejects.toThrow(ResourceAttributesRequirePlaceholderError);
    const error = await invited.catch((e: unknown) => e as Error);
    expect((error as Error).message).toContain("username");
    expect(await Invitation.count()).toEqual(0);
  });

  it("deferred invitations validate their invite keys", async () => {
    User.createResourceOnInvitation = false;

    const invited = await User.inviteBang({ email: "not-an-email" });

    expect(invited.errors.details.get(Symbol.for("email"))).toContainEqual({ error: ":invalid" });
    expect(await Invitation.count()).toEqual(0);
  });

  // PERMANENT-SKIP: `skip unless DEVISE_ORM == :mongoid` — Mongoid is not ported.
  it.skip("legacy invitation data migration is idempotent", () => {});

  // PERMANENT-SKIP: `skip unless DEVISE_ORM == :mongoid` — Mongoid is not ported.
  it.skip("legacy invitation migration processes multiple resources in a batch", () => {});
});

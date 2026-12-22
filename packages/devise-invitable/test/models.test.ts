import type {} from "@blazetrails/vitest-matchers";
import "./test-helper.js";
import type { Base } from "@blazetrails/activerecord";
import { classify, days } from "@blazetrails/activesupport";
import { constSet, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Devise, DeviseInvitable } from "../lib/index.js";
import { useTransactionalTests } from "./orm/active-record.js";
import { User } from "./trails-app/app/models/user.js";

class Invitable extends User {
  static {
    this.devise("invitable", { inviteFor: days(5), validateOnInvite: true });
  }
}
constSet(TopLevel, "Invitable", Invitable);

function isIncludeModule(klass: typeof Base, mod: string): boolean {
  return (
    (klass as typeof Base & { deviseModules: string[] }).deviseModules.includes(mod) &&
    isModuleIncluded(klass, constGet(Devise.Models!, classify(mod)) as object)
  );
}

function assertIncludeModules(klass: typeof Base, ...modules: string[]): void {
  for (const mod of modules) {
    expect(isIncludeModule(klass, mod), `${klass.name} not include ${mod}`).toBeTruthy();
  }

  for (const mod of Devise.ALL.filter((m) => !modules.includes(m))) {
    expect(!isIncludeModule(klass, mod), `${klass.name} include ${mod}`).toBeTruthy();
  }
}

describe("ModelsTest", () => {
  useTransactionalTests();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should include Devise modules", () => {
    assertIncludeModules(
      User,
      "databaseAuthenticatable",
      "registerable",
      "validatable",
      "confirmable",
      "invitable",
      "recoverable",
    );
  });

  it("should have a default value for invite_for", () => {
    expect(User.inviteFor).toEqual(0);
  });

  it("should have a default value for invitation_limit", () => {
    expect(User.invitationLimit).toBeNull();
  });

  it("does not create placeholder resources by default", () => {
    expect(Devise.createResourceOnInvitation).toEqual(false);
  });

  it("does not store invite keys until delivery by default", () => {
    expect(Devise.storeInviteKeysUntilDelivery).toEqual(false);
  });

  it("does not deliver invitations later by default", () => {
    expect(Devise.deliverInvitationLater).toEqual(false);
  });

  it("uses the default invitation delivery job and queue", () => {
    expect(Devise.invitationDeliveryJob).toEqual("DeviseInvitable::InvitationDeliveryJob");
    expect(Devise.invitationDeliveryQueueName).toEqual("mailers");
  });

  it("supersedes other invitations on acceptance by default", () => {
    expect(Devise.supersedeOtherInvitationsOnAccept).toEqual(true);
  });

  it("should have a default value for invite_key", () => {
    expect(User.inviteKey != null).toBeTruthy();
  });

  it("uses the root model class for invitations", () => {
    expect(User.deviseInvitableBaseClass()).toBe(User);
    expect(Invitable.deviseInvitableBaseClass()).toBe(User);
  });

  it("set a custom value for invite_for", () => {
    const oldInviteFor = User.inviteFor;
    User.inviteFor = days(5);

    expect(User.inviteFor).toEqual(days(5));

    User.inviteFor = oldInviteFor;
  });

  it("set a custom value for invite_key", () => {
    const oldInviteKey = User.inviteKey;
    User.inviteKey = { username: /^.+$/ };

    expect(User.inviteKey).toEqual({ username: /^.+$/ });

    User.inviteKey = oldInviteKey;
  });

  it("set a custom value for invitation_limit", () => {
    const oldInvitationLimit = User.invitationLimit;
    User.invitationLimit = 2;

    expect(User.invitationLimit).toEqual(2);

    User.invitationLimit = oldInvitationLimit;
  });

  it("warns when deprecated invited_by settings are configured globally", () => {
    const warn = vi.spyOn(DeviseInvitable.deprecator(), "warn").mockReturnValue(undefined);
    const settings = Devise as unknown as Record<string, unknown>;
    try {
      settings.invitedByClassName = "Admin";
      settings.invitedByForeignKey = "inviter_id";

      expect(warn.mock.calls.map(([message]) => message)).toEqual([
        expect.stringContaining("invited_by_class_name"),
        expect.stringContaining("invited_by_foreign_key"),
      ]);
    } finally {
      settings.__mattr_invitedByClassName__ = null;
      settings.__mattr_invitedByForeignKey__ = null;
    }
  });

  it("warns when deprecated invited_by settings are configured on a model", () => {
    const warn = vi.spyOn(DeviseInvitable.deprecator(), "warn").mockReturnValue(undefined);

    const model = class extends User {
      declare static invitedByClassName: unknown;
      declare static invitedByForeignKey: unknown;

      static {
        this.devise("invitable", {
          invitedByClassName: "Admin",
          invitedByForeignKey: "inviter_id",
        });
      }
    };

    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining("invited_by_class_name"),
      expect.stringContaining("invited_by_foreign_key"),
    ]);
    expect(model.invitedByClassName).toEqual("Admin");
    expect(model.invitedByForeignKey).toEqual("inviter_id");
  });

  it("set a default value for validate_on_invite", () => {
    expect(Invitable.validateOnInvite).toEqual(true);
  });

  it("invitable attributes", async () => {
    expect(await new User().invitationToken).toBeNull();
    expect(await new User().invitationSentAt).toBeNull();
    expect(new User().rawInvitationToken).toBeNull();
    expect(await new User().encryptedInvitationToken).toBeNull();
  });
});

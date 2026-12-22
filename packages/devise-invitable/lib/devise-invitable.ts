import {
  Deprecation,
  constantize,
  mattrAccessor,
  mattrReader,
  type Duration,
} from "@blazetrails/activesupport";
import { Devise as DeviseModule } from "@blazetrails/devise";
import type { DeviseNamespace } from "@blazetrails/devise/namespaces";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { defineAccessorHalf, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

import { DeviseInvitable } from "./namespaces.js";

export interface DeliveryJob {
  performLater(...args: unknown[]): Promise<unknown>;
}

declare module "@blazetrails/devise/namespaces" {
  interface DeviseNamespace {
    inviteFor: Duration | number | null;
    validateOnInvite: boolean;
    invitationLimit: number | null;
    inviteKey: Record<string, unknown>;
    resendInvitation: boolean;
    invitedByClassName: string | null;
    invitedByForeignKey: string | null;
    invitedByCounterCache: string | null;
    allowInsecureSignInAfterAccept: boolean;
    requirePasswordOnAccepting: boolean;
    createResourceOnInvitation: boolean;
    storeInviteKeysUntilDelivery: boolean;
    deliverInvitationLater: boolean;
    invitationDeliveryJob: string | DeliveryJob;
    invitationDeliveryQueueName: string;
    supersedeOtherInvitationsOnAccept: boolean;
  }
}

declare module "./namespaces.js" {
  interface DeviseInvitableNamespace {
    AmbiguousInviteKeyError: typeof AmbiguousInviteKeyError;
    InvitationDataTooLargeError: typeof InvitationDataTooLargeError;
    MissingInviteKeyError: typeof MissingInviteKeyError;
    ResourceAttributesRequirePlaceholderError: typeof ResourceAttributesRequirePlaceholderError;
    invitationDeliveryJob: typeof invitationDeliveryJob;
    deprecator: typeof deprecator;
    warnDeprecatedInvitedBySetting: typeof warnDeprecatedInvitedBySetting;
  }
}

export class AmbiguousInviteKeyError extends StandardError {}
export class InvitationDataTooLargeError extends ArgumentError {}
export class MissingInviteKeyError extends StandardError {}
export class ResourceAttributesRequirePlaceholderError extends ArgumentError {}

DeviseInvitable.AmbiguousInviteKeyError = AmbiguousInviteKeyError;
DeviseInvitable.InvitationDataTooLargeError = InvitationDataTooLargeError;
DeviseInvitable.MissingInviteKeyError = MissingInviteKeyError;
DeviseInvitable.ResourceAttributesRequirePlaceholderError =
  ResourceAttributesRequirePlaceholderError;

DeviseInvitable.autoload("AcceptanceToken", "devise_invitable/acceptance_token");
DeviseInvitable.autoload("Inviter", "devise_invitable/inviter");
DeviseInvitable.autoload("Invitation", "devise_invitable/invitation");
DeviseInvitable.loadPath["devise_invitable/invitation"] = () => import("./invitation.js");
DeviseInvitable.autoload("InvitationDelivery", "devise_invitable/invitation_delivery");
DeviseInvitable.autoload("InvitationDeliveryJob", "devise_invitable/invitation_delivery_job");
DeviseInvitable.loadPath["devise_invitable/invitation_delivery_job"] = () =>
  import("./invitation-delivery-job.js");
DeviseInvitable.autoload("Mailer", "devise_invitable/mailer");
DeviseInvitable.autoload("Mapping", "devise_invitable/mapping");
DeviseInvitable.autoload("ParameterSanitizer", "devise_invitable/parameter_sanitizer");
DeviseInvitable.Controllers.autoload("Helpers", "devise_invitable/controllers/helpers");

export function invitationDeliveryJob(): DeliveryJob {
  let job: unknown = Devise.invitationDeliveryJob;
  if (typeof job === "string") job = constantize(job);
  if (rbObjRespondTo(job, "performLater")) return job as DeliveryJob;

  throw new ArgumentError("Devise.invitation_delivery_job must respond to perform_later");
}

DeviseInvitable.invitationDeliveryJob = invitationDeliveryJob;

export const Devise: DeviseNamespace = DeviseModule;

mattrAccessor.call(Devise, "inviteFor");
Devise.inviteFor = 0;

mattrAccessor.call(Devise, "validateOnInvite");
Devise.validateOnInvite = false;

mattrAccessor.call(Devise, "invitationLimit");
Devise.invitationLimit = null;

mattrAccessor.call(Devise, "inviteKey");
Devise.inviteKey = { email: Devise.emailRegexp };

mattrAccessor.call(Devise, "resendInvitation");
Devise.resendInvitation = true;

mattrReader.call(Devise, "invitedByClassName");
defineAccessorHalf(Devise, "invitedByClassName", {
  set(value) {
    DeviseInvitable.warnDeprecatedInvitedBySetting("invited_by_class_name");
    (Devise as unknown as Record<string, unknown>).__mattr_invitedByClassName__ = value;
  },
});

mattrReader.call(Devise, "invitedByForeignKey");
defineAccessorHalf(Devise, "invitedByForeignKey", {
  set(value) {
    DeviseInvitable.warnDeprecatedInvitedBySetting("invited_by_foreign_key");
    (Devise as unknown as Record<string, unknown>).__mattr_invitedByForeignKey__ = value;
  },
});

mattrAccessor.call(Devise, "invitedByCounterCache");
Devise.invitedByCounterCache = null;

mattrAccessor.call(Devise, "allowInsecureSignInAfterAccept");
Devise.allowInsecureSignInAfterAccept = true;

mattrAccessor.call(Devise, "requirePasswordOnAccepting");
Devise.requirePasswordOnAccepting = true;

mattrAccessor.call(Devise, "createResourceOnInvitation");
Devise.createResourceOnInvitation = false;

mattrAccessor.call(Devise, "storeInviteKeysUntilDelivery");
Devise.storeInviteKeysUntilDelivery = false;

mattrAccessor.call(Devise, "deliverInvitationLater");
Devise.deliverInvitationLater = false;

mattrAccessor.call(Devise, "invitationDeliveryJob");
Devise.invitationDeliveryJob = "DeviseInvitable::InvitationDeliveryJob";

mattrAccessor.call(Devise, "invitationDeliveryQueueName");
Devise.invitationDeliveryQueueName = "mailers";

mattrAccessor.call(Devise, "supersedeOtherInvitationsOnAccept");
Devise.supersedeOtherInvitationsOnAccept = true;

let _deprecator: Deprecation | undefined;
export function deprecator(): Deprecation {
  return (_deprecator ??= new Deprecation("3.0", "DeviseInvitable"));
}

export function warnDeprecatedInvitedBySetting(setting: string): void {
  DeviseInvitable.deprecator().warn(
    `The ${setting} setting is deprecated and has no effect. ` +
      "Invitations now always use a polymorphic invited_by association " +
      "with invited_by_id and invited_by_type.",
  );
}

DeviseInvitable.deprecator = deprecator;
DeviseInvitable.warnDeprecatedInvitedBySetting = warnDeprecatedInvitedBySetting;

Devise.addModule("invitable", {
  controller: "invitations",
  model: "devise_invitable/models",
  route: { invitation: [null, "new", "accept"] },
});

export { DeviseInvitable };

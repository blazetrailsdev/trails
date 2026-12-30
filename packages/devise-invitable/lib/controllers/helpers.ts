import { Concern, camelize, extend } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import "../devise-invitable.js";
import { DeviseInvitable } from "../namespaces.js";

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      afterInvitePathFor(inviter: unknown, invitee?: unknown): string | Promise<string>;
      afterAcceptPathFor(resource: unknown): string | Promise<string>;
      invalidTokenPathFor(resourceName: string): string | Promise<string>;
      /** @returnsUnknown PERMANENT */
      authenticateInviterBang(): unknown;
      invitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
      invitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
      newInvitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
      newInvitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
      acceptInvitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
      acceptInvitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
    }
  }
}

declare module "@blazetrails/actionview" {
  interface Base {
    invitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
    invitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
    newInvitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
    newInvitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
    acceptInvitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
    acceptInvitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
  }
}

interface Host {
  resourceName(): string;
  signedInRootPath(resourceOrScope: unknown): string;
  afterSignOutPathFor(resourceOrScope: unknown): string;
}

export class Helpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  afterInvitePathFor(inviter: unknown, _invitee: unknown = null): string {
    return (this as unknown as Host).signedInRootPath(inviter);
  }

  afterAcceptPathFor(resource: unknown): string {
    return (this as unknown as Host).signedInRootPath(resource);
  }

  invalidTokenPathFor(resourceName: string): string {
    return (this as unknown as Host).afterSignOutPathFor(resourceName);
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  authenticateInviterBang(): unknown {
    return rbFSend(this, `authenticate${camelize((this as unknown as Host).resourceName())}Bang`, {
      force: true,
    });
  }
}

extend(Helpers, Concern);
Concern.included.call(Helpers, null, function () {});

DeviseInvitable.Controllers.Helpers = Helpers;

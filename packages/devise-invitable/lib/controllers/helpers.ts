import { Concern, camelize, extend } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import "../devise-invitable.js";
import { DeviseInvitable } from "../namespaces.js";

interface Host {
  resourceName(): string;
  signedInRootPath(resourceOrScope: unknown): string;
  afterSignOutPathFor(resourceOrScope: unknown): string;
}

export class Helpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  afterInvitePathFor(inviter: unknown, _invitee: unknown = null): unknown {
    return (this as unknown as Host).signedInRootPath(inviter);
  }

  afterAcceptPathFor(resource: unknown): unknown {
    return (this as unknown as Host).signedInRootPath(resource);
  }

  invalidTokenPathFor(resourceName: string): unknown {
    return (this as unknown as Host).afterSignOutPathFor(resourceName);
  }

  /** @internal */
  authenticateInviterBang(): unknown {
    return rbFSend(this, `authenticate${camelize((this as unknown as Host).resourceName())}Bang`, {
      force: true,
    });
  }
}

extend(Helpers, Concern);
Concern.included.call(Helpers, null, function () {});

DeviseInvitable.Controllers.Helpers = Helpers;

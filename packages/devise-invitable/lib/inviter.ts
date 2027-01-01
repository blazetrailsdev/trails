import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, isPresent } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import "./devise-invitable.js";
import type { Invitation } from "./invitation.js";
import { DeviseInvitable } from "./namespaces.js";

export type InviterRecord = Base &
  Inviter & {
    invitation_limit?: number | null;
    sentInvitations: ReturnType<typeof Invitation.pending>;
  };

export interface InviterClass {
  invitationLimit: number | null;
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "invitationLimit");

export class Inviter {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  /** @internal */
  declare _invitationLimit?: number | null;

  get invitationLimit(): number | null {
    const self = this as unknown as InviterRecord;
    const storedLimit = this.isInvitationLimitAttribute()
      ? (self.get("invitation_limit") as number | null)
      : this._invitationLimit;
    return storedLimit ?? (this.constructor as unknown as InviterClass).invitationLimit;
  }

  async hasInvitationsLeft(this: InviterRecord): Promise<boolean> {
    const klass = this.constructor as unknown as InviterClass;
    if (isPresent(klass.invitationLimit)) {
      if (!this.isInvitationLimitAttribute()) {
        return (await this.sentInvitations.count()) < klass.invitationLimit!;
      }

      if (this.invitationLimit != null) {
        return this.invitationLimit > 0;
      } else {
        return klass.invitationLimit! > 0;
      }
    } else {
      return true;
    }
  }

  /** @internal */
  async decrementInvitationLimitBang(this: InviterRecord): Promise<boolean | null | undefined> {
    const klass = this.constructor as unknown as InviterClass;
    if (isPresent(klass.invitationLimit)) {
      if (!this.isInvitationLimitAttribute()) return null;

      if (this.invitationLimit == null) this.invitation_limit = klass.invitationLimit;
      return await this.updateAttribute("invitation_limit", this.invitationLimit! - 1);
    }
    return null;
  }

  /** @internal */
  isInvitationLimitAttribute(): boolean {
    return (
      rbObjRespondTo(this, "hasAttribute") &&
      (this as unknown as InviterRecord).hasAttribute("invitation_limit")
    );
  }
}

extend(Inviter, Concern);
Object.defineProperty(Inviter, "ClassMethods", { value: ClassMethods });
Concern.included.call(Inviter, null, function (this: typeof Base) {
  this.hasMany("sentInvitations", {
    className: "DeviseInvitable::Invitation",
    as: "invitedBy",
    dependent: "nullify",
  });

  extend(this, ClassMethods);
  if (!rbObjRespondTo(this, "invitationLimit")) {
    rbModDefineMethod(
      this,
      "invitationLimit=",
      function (this: Inviter, invitationLimit: number | null) {
        this._invitationLimit = invitationLimit;
      },
    );
  }
});

DeviseInvitable.Inviter = Inviter;

declare module "./namespaces.js" {
  namespace DeviseInvitable {
    interface Inviter {
      get sentInvitations(): ReturnType<typeof Invitation.pending>;
      get invitationLimit(): number | null;
      hasInvitationsLeft(): Promise<boolean>;
      decrementInvitationLimitBang(): Promise<boolean | null | undefined>;
      isInvitationLimitAttribute(): boolean;
    }

    namespace Inviter {
      type ClassMethods = InviterClass;
    }
  }
}

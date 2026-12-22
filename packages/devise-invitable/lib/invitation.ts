import "./constants.invitation.generated.js";
import { Base } from "@blazetrails/activerecord";
import {
  constantize,
  isBlank,
  isPresent,
  presence,
  type Duration,
} from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { flatten, toH } from "@blazetrails/ruby-compat/array";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Devise } from "./devise-invitable.js";
import { InvitationDelivery } from "./invitation-delivery.js";
import type { InviterRecord } from "./inviter.js";
import type { InvitableClass, InvitableRecord, InvitationsProxy } from "./models.js";
import { DeviseInvitable } from "./namespaces.js";

type InviteKey = Record<string, unknown>;
type Options = Record<string, unknown>;

type InvitationColumns = {
  invitation_token: string | null;
  invitation_created_at: Time | null;
  invitation_sent_at: Time | null;
  invitation_accepted_at: Time | null;
  superseded_at: Time | null;
  superseded_reason: string | null;
  revoked_at: Time | null;
  resource_created_at: Time | null;
  invite_key: InviteKey;
  invite_key_digest: string | null;
  invitable_id: unknown;
  invitable_type: string | null;
  invited_by_id: unknown;
  invited_by_type: string | null;
  invitable: InvitableRecord | null | Promise<InvitableRecord | null>;
  invitedBy: InviterRecord | null | Promise<InviterRecord | null>;
};

export interface Invitation extends InvitationColumns {
  /** @noRailsEquivalent PERMANENT */
  setInvitable: (value: InvitableRecord | null) => Promise<unknown>;
  /** @noRailsEquivalent PERMANENT */
  setInvitedBy: (value: InviterRecord | null) => Promise<unknown>;
}

export class Invitation extends Base {
  declare static pending: () => InvitationsProxy;
  declare static provisioning: () => InvitationsProxy;
  declare static accepted: () => InvitationsProxy;

  /** @internal */
  declare _invitationData?: Options | null;
  /** @internal */
  declare _transientInviteKey?: InviteKey | null;

  static {
    this.tableName = "devise_invitations";

    this.belongsTo("invitable", { polymorphic: true, optional: true });
    const invitedByOptions: Options = { polymorphic: true, optional: true, autosave: true };
    if (Devise.invitedByCounterCache) {
      invitedByOptions.counterCache = Devise.invitedByCounterCache;
    }
    this.belongsTo("invitedBy", invitedByOptions);

    this.beforeValidation(":setInviteKeyDigest");

    this.scope("pending", function () {
      return this.where({ invitation_accepted_at: null, superseded_at: null, revoked_at: null });
    });
    this.scope("provisioning", function () {
      return this.where().not({ resource_created_at: null });
    });
    this.scope("accepted", function () {
      return this.where().not({ invitation_accepted_at: null });
    });
  }

  get invitationData(): Options | null {
    return this._invitationData ?? null;
  }

  set invitationData(value: Options | null) {
    this._invitationData = value;
  }

  get transientInviteKey(): InviteKey | null {
    return this._transientInviteKey ?? null;
  }

  set transientInviteKey(value: InviteKey | null) {
    this._transientInviteKey = value;
  }

  isPending(): boolean {
    return (
      this.invitation_accepted_at == null && this.superseded_at == null && this.revoked_at == null
    );
  }

  isProvisioning(): boolean {
    return isPresent(this.resource_created_at);
  }

  isInvitationPeriodValid(period: Duration | number | null): boolean {
    return (
      this.invitation_sent_at != null &&
      (Math.trunc(Number(period ?? 0)) === 0 ||
        cmp(this.invitation_sent_at.utc(), (period as Duration).ago())! >= 0)
    );
  }

  deliver(options: Options = {}): Promise<unknown> {
    return InvitationDelivery.call(this, { options });
  }

  deliverLater(options: Options = {}): Promise<unknown> {
    return InvitationDelivery.enqueue(this, { options });
  }

  get inviteKey(): InviteKey {
    return this.invite_key;
  }

  get inviteKeyForAcceptance(): InviteKey {
    return presence(this.transientInviteKey) ?? this.inviteKey;
  }

  clearInviteKey(): void {
    this.transientInviteKey = null;
    if (isPresent(this.inviteKey)) this.invite_key = {};
  }

  static digestFor(resourceType: string | null, inviteKey: InviteKey): string {
    const components = flatten(
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- inviteKey may be a HashWithIndifferentAccess
      Object.entries(toH(inviteKey))
        .map(([key, value]) => [key, rbObjAsString(value)])
        .sort((a, b) => cmp(a, b)!),
    );
    return Digest.SHA256.hexdigest([resourceType, ...components].join("\0"));
  }

  /** @internal */
  private setInviteKeyDigest(): void {
    if (
      this.transientInviteKey == null &&
      isBlank(this.inviteKey) &&
      isPresent(this.invite_key_digest)
    ) {
      return;
    }

    this.invite_key_digest = (this.constructor as typeof Invitation).digestFor(
      this.invitable_type,
      this.inviteKeyForAcceptance,
    );
    if (this.transientInviteKey != null) {
      this.invite_key = (constantize(this.invitable_type!) as InvitableClass)
        .storeInviteKeysUntilDelivery
        ? this.transientInviteKey
        : {};
    }
  }
}

DeviseInvitable.Invitation = Invitation;

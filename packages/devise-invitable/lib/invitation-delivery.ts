import { constantize, isBlank, presence } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { MissingInviteKeyError } from "./devise-invitable.js";
import type { Invitation } from "./invitation.js";
import type { InvitableClass, InvitableRecord } from "./models.js";
import { DeviseInvitable } from "./namespaces.js";

interface DeliveryOptions {
  resource?: InvitableRecord | null;
  acceptanceToken?: string | null;
  options?: Record<string, unknown>;
}

export class InvitationDelivery {
  /** @internal */
  private _invitation: Invitation;
  /** @internal */
  private _resource: InvitableRecord | null;
  /** @internal */
  private _acceptanceToken: string | null;
  /** @internal */
  private _options: Record<string, unknown>;
  /** @internal */
  private _deliverNow: boolean;

  static call(
    invitation: Invitation,
    { resource = null, acceptanceToken = null, options = {} }: DeliveryOptions = {},
  ): Promise<unknown> {
    return new this(invitation, { resource, acceptanceToken, options }).deliver();
  }

  static deliverNow(
    invitation: Invitation,
    { resource = null, acceptanceToken = null, options = {} }: DeliveryOptions = {},
  ): Promise<unknown> {
    return new this(invitation, {
      resource,
      acceptanceToken,
      options,
      deliverNow: true,
    }).deliver();
  }

  static async enqueue(
    invitation: Invitation,
    { resource = null, acceptanceToken = null, options = {} }: DeliveryOptions = {},
  ): Promise<unknown> {
    const delivery = new this(invitation, { resource, acceptanceToken, options });
    if (!delivery.isDeliverable()) return null;

    return await DeviseInvitable.invitationDeliveryJob().performLater(
      invitation,
      await delivery.acceptanceToken(),
      options,
    );
  }

  constructor(
    invitation: Invitation,
    {
      resource = null,
      acceptanceToken = null,
      options = {},
      deliverNow = false,
    }: DeliveryOptions & { deliverNow?: boolean } = {},
  ) {
    this._invitation = invitation;
    this._resource = resource;
    this._acceptanceToken = acceptanceToken;
    this._options = options;
    this._deliverNow = deliverNow;
  }

  async deliver(): Promise<unknown> {
    try {
      if (!this.isDeliverable()) return null;

      const token = await this.acceptanceToken();
      this.invitation.invitation_sent_at = Time.now().utc();
      const delivery = await this.sendNotification(token);
      this.invitation.clearInviteKey();
      await this.invitation.saveBang();
      return delivery;
    } catch (error) {
      this.invitation.invitation_sent_at = null;
      throw error;
    }
  }

  isDeliverable(): boolean {
    return this.invitation.isPending() && this.invitation.invitation_sent_at == null;
  }

  async acceptanceToken(): Promise<string> {
    return (this._acceptanceToken ??= await (await this.resource()).prepareInvitationDelivery());
  }

  /** @internal */
  private get invitation(): Invitation {
    return this._invitation;
  }

  /** @internal */
  private get options(): Record<string, unknown> {
    return this._options;
  }

  /** @internal */
  private async sendNotification(token: string): Promise<unknown> {
    const resource = await this.resource();
    if (this._deliverNow) {
      return await resource.sendInvitationNotificationNow(token, this.options);
    } else {
      return await resource.sendDeviseNotification("invitationInstructions", token, this.options);
    }
  }

  /** @internal */
  private async resource(): Promise<InvitableRecord> {
    if (this._resource == null) {
      const resolvedResource =
        (await this.invitation.invitable) ?? (await this.resourceFromInviteKey());
      resolvedResource._currentInvitation = this.invitation;
      this._resource = resolvedResource;
    }
    return this._resource;
  }

  /** @internal */
  private async resourceFromInviteKey(): Promise<InvitableRecord> {
    const inviteKey =
      presence(this.invitation.inviteKeyForAcceptance) ?? (await this.inviteKeyFromToken());
    if (isBlank(inviteKey)) {
      throw new MissingInviteKeyError(
        "Cannot deliver a resource-less invitation without an acceptance token or stored invite key",
      );
    }

    return new (constantize(this.invitation.invitable_type!) as InvitableClass)(inviteKey);
  }

  /** @internal */
  private async inviteKeyFromToken(): Promise<Record<string, unknown> | null> {
    if (this._acceptanceToken == null) return null;

    const resourceClass = constantize(this.invitation.invitable_type!) as InvitableClass;
    const [tokenInvitation, inviteKey] = await resourceClass.invitationAndKeyFromToken(
      this._acceptanceToken,
    );
    return tokenInvitation?.id === this.invitation.id ? inviteKey : null;
  }
}

DeviseInvitable.InvitationDelivery = InvitationDelivery;

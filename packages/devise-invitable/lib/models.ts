import { Base, type Relation } from "@blazetrails/activerecord";
import { Callbacks } from "@blazetrails/activemodel";
import {
  Concern,
  extend,
  isBlank,
  isPresent,
  presence,
  SecurityUtils,
  withIndifferentAccess,
  type Duration,
  type HashWithIndifferentAccess,
} from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import type { ModelClass } from "@blazetrails/devise/models";
import { toH } from "@blazetrails/ruby-compat/array";
import { hashDelete, keys } from "@blazetrails/ruby-compat/hash";
import {
  classModule,
  include,
  rbCallSuper,
  rbClassInheritedP,
} from "@blazetrails/ruby-compat/include";
import {
  defineAccessorHalf,
  rbFSend,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import type { Range } from "@blazetrails/ruby-compat/range";
import { rbEqq, rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import {
  AmbiguousInviteKeyError,
  Devise,
  ResourceAttributesRequirePlaceholderError,
} from "./devise-invitable.js";
import { AcceptanceToken } from "./acceptance-token.js";
import type { Invitation } from "./invitation.js";
import { InvitationDelivery } from "./invitation-delivery.js";
import { Inviter, type InviterRecord } from "./inviter.js";
import { DeviseInvitable } from "./namespaces.js";
import "./models/authenticatable.js";

type Options = Record<string, unknown>;
type Attributes = Options | HashWithIndifferentAccess<unknown>;
type MaybePromise<T> = T | Promise<T>;
type InvitableBlock = (invitable: InvitableRecord) => unknown;

type InviterModel = Base & DeviseInvitable.Inviter;

type Overridden =
  | "reload"
  | "isValidPassword"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "isPasswordRequired"
  | "isSendPasswordChangeNotification"
  | "clearResetPasswordToken";

export type InvitationsProxy = Relation<Invitation> & {
  pending(): InvitationsProxy;
  provisioning(): InvitationsProxy;
  accepted(): InvitationsProxy;
};

export type InvitableRecord = Omit<InviterRecord, "constructor"> &
  Omit<Invitable, Overridden> & {
    password: string | null;
    encrypted_password: string | null;
    reset_password_token: string | null;
    confirmed_at?: Time | null;
    deviseInvitations: InvitationsProxy;
    pendingInvitations: InvitationsProxy;
    clearResetPasswordToken(): void | Promise<void>;
    deviseMailer(): unknown;
    isConfirmationRequired?(): boolean;
    skipReconfirmationBang?(): void;
    isActiveForAuthentication(): boolean | null | Promise<boolean | null>;
    downcaseKeys(): void;
    stripWhitespace(): void;
    sendDeviseNotification(notification: string, ...args: unknown[]): Promise<unknown>;
  };

export interface InvitableClass {
  new (attributes?: unknown): InvitableRecord;
  name: string;
  baseClass: InvitableClass;
  rootClass: InvitableClass;
  inviteFor: Duration | number | null;
  validateOnInvite: boolean;
  invitationLimit: number | null;
  inviteKey: Options;
  resendInvitation: boolean;
  requirePasswordOnAccepting: boolean;
  createResourceOnInvitation: boolean;
  storeInviteKeysUntilDelivery: boolean;
  deliverInvitationLater: boolean;
  supersedeOtherInvitationsOnAccept: boolean;
  stripWhitespaceKeys: string[];
  caseInsensitiveKeys: string[];
  passwordLength: Range<number>;
  setCallback(...args: unknown[]): void;
  toAdapter(): {
    findFirst(options: Options): Promise<Base | null>;
    findAll(options: Options): Relation<Base>;
  };
  deviseParameterFilter(): { filter(conditions: Attributes): Attributes };
  findOrInitializeWithErrors(
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ): Promise<InvitableRecord>;
  deviseInvitableBaseClass(): InvitableClass;
  inviteKeyFields(): string[];
  _invite(
    attributes?: Attributes,
    invitedBy?: InviterRecord | null,
    options?: Options,
    block?: InvitableBlock,
  ): Promise<[InvitableRecord, unknown]>;
  findByInvitationToken(
    originalToken: string | null,
    onlyValid: boolean,
  ): Promise<InvitableRecord | null>;
  pendingInvitationsFor(attributes: Attributes): Promise<Invitation[]>;
  normalizedInviteKeys(attributes: Attributes): Options;
  invitationAndKeyFromToken(originalToken: string): Promise<[Invitation | null, Options | null]>;
  /** @internal */
  legacyInvitationAndKey(originalToken: string): Promise<[Invitation | null, Options | null]>;
  /** @internal */
  ensureUniqueInviteKeyMatchBang(
    requiredAttributes: string[],
    attributes: Attributes,
  ): Promise<void>;
  /** @internal */
  randomPassword(): string;
}

interface TokenGenerator {
  digest(klass: unknown, column: string, value: unknown): string | false;
  generate(klass: unknown, column: string): Promise<[string, string]>;
}

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    Invitable?: typeof Invitable;
  }
}

export class Invitable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
  declare static aroundInvitationCreated: (...args: unknown[]) => void;
  declare static aroundInvitationAccepted: (...args: unknown[]) => void;
  declare static createdByInvite: () => Relation<Base>;
  declare static invitationNotAccepted: () => Relation<Base>;
  declare static invitationAccepted: () => Relation<Base>;
  declare static noActiveInvitation: () => Relation<Base>;

  /** @internal */
  declare _skipInvitation?: boolean | null;
  /** @internal */
  declare _completingInvite?: boolean | null;
  /** @internal */
  declare _registeringDirectly?: boolean | null;
  /** @internal */
  declare _currentInvitation?: Invitation | null;
  /** @internal */
  declare _invitedByForNextInvitation?: InviterRecord | null;
  /** @internal */
  declare _acceptanceToken?: string | null;
  /** @internal */
  declare _rawInvitationToken?: string | null;
  /** @internal */
  declare _acceptingInvitation?: boolean;
  /** @internal */
  declare _acceptedInvitationForProvisionedResource?: boolean;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }

  get skipInvitation(): boolean | null {
    return this._skipInvitation ?? null;
  }

  set skipInvitation(value: boolean | null) {
    this._skipInvitation = value;
  }

  get completingInvite(): boolean | null {
    return this._completingInvite ?? null;
  }

  set completingInvite(value: boolean | null) {
    this._completingInvite = value;
  }

  get registeringDirectly(): boolean | null {
    return this._registeringDirectly ?? null;
  }

  set registeringDirectly(value: boolean | null) {
    this._registeringDirectly = value;
  }

  get invitedByForNextInvitation(): InviterRecord | null {
    return this._invitedByForNextInvitation ?? null;
  }

  set invitedByForNextInvitation(value: InviterRecord | null) {
    this._invitedByForNextInvitation = value;
  }

  get acceptanceToken(): string | null {
    return this._acceptanceToken ?? null;
  }

  /** @inventedArm if — PERMANENT */
  get currentInvitation(): MaybePromise<Invitation | null> {
    if (this._currentInvitation != null) return this._currentInvitation;
    const self = this as unknown as InvitableRecord;
    if (!self.isPersisted()) return null;
    return (async () =>
      (this._currentInvitation =
        (await self.deviseInvitations.pending().order({ invitation_created_at: "desc" }).first()) ??
        (await self.deviseInvitations.order({ invitation_created_at: "desc" }).first())))();
  }

  reload(this: InvitableRecord, ...args: unknown[]): Promise<InvitableRecord> {
    this._currentInvitation = null;
    return rbCallSuper(this, Invitable.prototype.reload, ...args) as Promise<InvitableRecord>;
  }

  /** @inventedArm if — PERMANENT */
  get invitationToken(): MaybePromise<string | null> {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invitation_token ?? null);
    }
    return currentInvitation?.invitation_token ?? null;
  }

  async setInvitationToken(value: string | null): Promise<void> {
    const currentInvitation = await this.currentInvitation;
    if (currentInvitation != null) currentInvitation.invitation_token = value;
  }

  get rawInvitationToken(): string | null {
    return this.acceptanceToken ?? this._rawInvitationToken ?? null;
  }

  /** @inventedArm if — PERMANENT */
  get invitationCreatedAt(): MaybePromise<Time | null> {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invitation_created_at ?? null);
    }
    return currentInvitation?.invitation_created_at ?? null;
  }

  setInvitationCreatedAt(value: unknown): Promise<void> {
    return this.assignInvitationAttribute("invitation_created_at", value);
  }

  /** @inventedArm if — PERMANENT */
  get invitationSentAt(): MaybePromise<Time | null> {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invitation_sent_at ?? null);
    }
    return currentInvitation?.invitation_sent_at ?? null;
  }

  setInvitationSentAt(value: unknown): Promise<void> {
    return this.assignInvitationAttribute("invitation_sent_at", value);
  }

  /** @inventedArm if — PERMANENT */
  get invitationAcceptedAt(): MaybePromise<Time | null> {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invitation_accepted_at ?? null);
    }
    return currentInvitation?.invitation_accepted_at ?? null;
  }

  setInvitationAcceptedAt(value: unknown): Promise<void> {
    return this.assignInvitationAttribute("invitation_accepted_at", value);
  }

  /** @inventedArm if — PERMANENT */
  get invitedBy(): MaybePromise<InviterRecord | null> {
    if (Object.hasOwn(this, "_invitedByForNextInvitation")) {
      return this.invitedByForNextInvitation;
    } else {
      const currentInvitation = this.currentInvitation;
      if (currentInvitation instanceof Promise) {
        return currentInvitation.then((invitation) => invitation?.invitedBy ?? null);
      }
      return currentInvitation?.invitedBy ?? null;
    }
  }

  async setInvitedBy(value: InviterRecord | null): Promise<void> {
    const currentInvitation = await this.currentInvitation;
    if (currentInvitation != null) {
      await currentInvitation.setInvitedBy(value);
    } else {
      this.invitedByForNextInvitation = value;
    }
  }

  /** @inventedArm if — PERMANENT */
  get invitedById(): unknown {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invited_by_id ?? null);
    }
    return currentInvitation?.invited_by_id ?? null;
  }

  /** @inventedArm if — PERMANENT */
  get invitedByType(): MaybePromise<string | null> {
    const currentInvitation = this.currentInvitation;
    if (currentInvitation instanceof Promise) {
      return currentInvitation.then((invitation) => invitation?.invited_by_type ?? null);
    }
    return currentInvitation?.invited_by_type ?? null;
  }

  async acceptInvitation(): Promise<void> {
    const currentInvitation = await this.currentInvitation;
    if (currentInvitation == null) return;

    currentInvitation.invitation_accepted_at = Time.now().utc();
    currentInvitation.invitation_token = null;
  }

  async acceptInvitationBang(this: InvitableRecord): Promise<boolean | null> {
    if (!(await this.currentInvitation)?.isPending()) return null;

    this._acceptedInvitationForProvisionedResource = await this.isResourcePreviouslyProvisioned();
    const provisioningAcceptance = !this.isAcceptedInvitationForProvisionedResource();
    let previousConfirmedAt: Time | null = null;
    if (rbObjRespondTo(this, "confirmed_at")) previousConfirmedAt = this.confirmed_at!;
    this._acceptingInvitation = true;
    if (rbObjRespondTo(this, "skipReconfirmationBang")) this.skipReconfirmationBang!();
    const saved = await this.runCallbacks("invitationAccepted", async () => {
      const acceptedAt = Time.now().utc();
      if (rbObjRespondTo(this, "confirmed_at=")) this.confirmed_at ??= acceptedAt;

      if (await this.save()) {
        const currentInvitation = (await this.currentInvitation)!;
        await currentInvitation.setInvitable(this);
        if (provisioningAcceptance) currentInvitation.resource_created_at ??= acceptedAt;
        currentInvitation.invitation_accepted_at = acceptedAt;
        currentInvitation.invitation_token = null;
        await currentInvitation.saveBang();
        await this.resolveOtherInvitationsAfterAcceptanceBang(acceptedAt);
        this.resetDeviseInvitationAssociations();
        return true;
      } else {
        return false;
      }
    });
    if (!rtest(saved)) await this.rollbackAcceptedInvitation(previousConfirmedAt);
    this._acceptingInvitation = false;
    return saved as boolean;
  }

  async rollbackAcceptedInvitation(
    this: InvitableRecord,
    previousConfirmedAt: Time | null = null,
  ): Promise<void> {
    const invitation = await this.currentInvitation;
    if (invitation?.isPersisted()) await invitation.reload();
    if (rbObjRespondTo(this, "confirmed_at=")) this.confirmed_at = previousConfirmedAt;
  }

  isCreatedByInvite(this: InvitableRecord): Promise<boolean> {
    return this.deviseInvitations.provisioning().isExists();
  }

  async isResourcePreviouslyProvisioned(this: InvitableRecord): Promise<boolean> {
    return this.isPersisted() && !(await this.isInvitationPending());
  }

  isAcceptedInvitationForProvisionedResource(): boolean {
    return !!this._acceptedInvitationForProvisionedResource;
  }

  async isInvitationPending(this: InvitableRecord): Promise<boolean> {
    if (!this.isPersisted()) return false;

    const invitations = this.pendingInvitations;
    if (this.isDeviseInvitableAssociationLoaded(invitations)) {
      return await invitations.isAny();
    }

    return await invitations.isExists();
  }

  async isInvitedToSignUp(this: InvitableRecord): Promise<boolean> {
    return this.isAcceptingInvitation() || (await this.isInvitationPending());
  }

  isAcceptingInvitation(): boolean {
    return Object.hasOwn(this, "_acceptingInvitation") && this._acceptingInvitation!;
  }

  async isInvitationAccepted(this: InvitableRecord): Promise<boolean> {
    return !this.isAcceptingInvitation() && (await this.deviseInvitations.accepted().isExists());
  }

  async isAcceptedOrNotInvited(this: InvitableRecord): Promise<boolean> {
    return (await this.isInvitationAccepted()) || !(await this.isInvitedToSignUp());
  }

  /** @returnsUnknown PERMANENT */
  async inviteBang(
    this: InvitableRecord,
    invitedBy: InviterRecord | null = null,
    options: Options = {},
    block?: InvitableBlock,
  ): Promise<unknown> {
    const klass = this.constructor as unknown as InvitableClass;
    options = { ...options };
    const invitationData = hashDelete(options, "invitationData") as Options | null;
    const resourceWasNew = this.isNewRecord();
    if (this.isNewRecordAndRespondsTo("isConfirmationRequired")) {
      this.isConfirmationRequired = () => false;
    }

    if (block !== undefined) await block(this);
    if (this.isNewRecordAndRespondsTo("downcaseKeys")) this.downcaseKeys();
    if (this.isNewRecordAndRespondsTo("stripWhitespace")) this.stripWhitespace();
    const invitation = await this.buildDeviseInvitation(invitedBy);
    invitation.invitationData = invitationData;
    if (Object.hasOwn(this, "_invitedByForNextInvitation")) {
      delete this._invitedByForNextInvitation;
    }
    this._currentInvitation = invitation;
    await this.generateInvitationToken();

    return await this.runCallbacks("invitationCreated", async () => {
      invitation.invitationData = AcceptanceToken.normalizeInvitationData(
        invitation.invitationData,
      );
      const now = Time.now().utc();
      invitation.invitation_created_at = now;

      const validate = Object.hasOwn(options, "validate")
        ? options.validate
        : klass.validateOnInvite;
      const saveInvitation =
        !klass.createResourceOnInvitation || (await this.save({ validate: validate as boolean }));
      if (saveInvitation) {
        if (klass.createResourceOnInvitation) {
          await invitation.setInvitable(this);
          if (resourceWasNew) invitation.resource_created_at = now;
        }
        await invitation.saveBang();
        this.resetDeviseInvitationAssociations();
        await this.generateAcceptanceToken();
        const inviter = await invitation.invitedBy;
        if (isPresent(inviter)) await inviter!.decrementInvitationLimitBang();
        if (!rtest(this.skipInvitation)) {
          if (klass.deliverInvitationLater) {
            return await this.enqueueInvitationDelivery(options);
          } else {
            return await this.deliverInvitation(options);
          }
        }
      }
      return null;
    });
  }

  async isValidInvitation(this: InvitableRecord): Promise<boolean | undefined> {
    return (await this.currentInvitation)?.isPending() && (await this.isInvitationPeriodValid());
  }

  async isValidPassword(this: InvitableRecord, password: string | null): Promise<boolean | null> {
    if (!(!this.isAcceptingInvitation() && (await this.isBlockFromInvitation()))) {
      return (await rbCallSuper(this, Invitable.prototype.isValidPassword, password)) as boolean;
    }
    return null;
  }

  async isActiveForAuthentication(this: InvitableRecord): Promise<boolean> {
    const active = await rbCallSuper(this, Invitable.prototype.isActiveForAuthentication);
    return rtest(active) && !(await this.isBlockFromInvitation());
  }

  async inactiveMessage(this: InvitableRecord): Promise<string> {
    return (await this.isBlockFromInvitation())
      ? ":invited"
      : ((await rbCallSuper(this, Invitable.prototype.inactiveMessage)) as string);
  }

  isSendPasswordChangeNotification(this: InvitableRecord): boolean {
    return (
      rtest(rbCallSuper(this, Invitable.prototype.isSendPasswordChangeNotification)) &&
      !this.isAcceptingInvitation()
    );
  }

  async isPasswordRequired(this: InvitableRecord): Promise<boolean> {
    return (
      (this.isAcceptingInvitation() &&
        !(await this.isResourcePreviouslyProvisioned()) &&
        (this.constructor as unknown as InvitableClass).requirePasswordOnAccepting) ||
      ((await rbCallSuper(this, Invitable.prototype.isPasswordRequired)) as boolean)
    );
  }

  async unauthenticatedMessage(this: InvitableRecord): Promise<string> {
    return (await this.isBlockFromInvitation())
      ? ":invited"
      : ((await rbCallSuper(this, Invitable.prototype.unauthenticatedMessage)) as string);
  }

  async clearResetPasswordToken(this: InvitableRecord): Promise<void> {
    const resetPasswordTokenPresent = isPresent(this.reset_password_token);
    await rbCallSuper(this, Invitable.prototype.clearResetPasswordToken);
    if (resetPasswordTokenPresent && rtest(await this.isValidInvitation())) {
      await this.acceptInvitationBang();
    }
  }

  clearErrorsOnValidKeys(this: InvitableRecord): void {
    for (const [key, value] of Object.entries(
      (this.constructor as unknown as InvitableClass).inviteKey,
    )) {
      if (rbEqq(value, (this as unknown as Options)[key])) this.errors.delete(key);
    }
  }

  /** @returnsUnknown PERMANENT */
  async deliverInvitation(this: InvitableRecord, options: Options = {}): Promise<unknown> {
    return await InvitationDelivery.call((await this.currentInvitation)!, {
      resource: this,
      acceptanceToken: this.acceptanceToken,
      options,
    });
  }

  get encryptedInvitationToken(): MaybePromise<string | null> {
    return this.invitationToken;
  }

  isConfirmationRequiredForInvited(this: InvitableRecord): boolean {
    return rbObjRespondTo(this, "isConfirmationRequired") && this.isConfirmationRequired!();
  }

  async invitationDueAt(this: InvitableRecord): Promise<Time | null> {
    const klass = this.constructor as unknown as InvitableClass;
    if (rbEqual(klass.inviteFor, 0) || klass.inviteFor == null) return null;

    const time = await this.invitationSentAt;
    if (time == null) return null;

    return time.plus(klass.inviteFor as number);
  }

  addTakenError(this: InvitableRecord, key: string): void {
    this.errors.add(key, ":taken");
  }

  async isInvitationTaken(this: InvitableRecord): Promise<boolean> {
    return this.isPersisted() && !(await this.isInvitationPending());
  }

  async revokeInvitationBang(this: InvitableRecord): Promise<Base | false | null> {
    const invitation = await this.currentInvitation;
    if (!invitation?.isPending()) return null;

    const removePlaceholder = invitation.isProvisioning();
    await invitation.updateBang({ revoked_at: Time.now().utc(), invitation_token: null });
    this.resetDeviseInvitationAssociations();
    if (removePlaceholder) return await this.destroy();
    return null;
  }

  /** @internal */
  isDeviseInvitableAssociationLoaded(association: InvitationsProxy): boolean {
    if (rbObjRespondTo(association, "isLoaded")) return association.isLoaded;

    return (association as unknown as { _isLoaded(): boolean })._isLoaded();
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  async enqueueInvitationDelivery(this: InvitableRecord, options: Options): Promise<unknown> {
    return await InvitationDelivery.enqueue((await this.currentInvitation)!, {
      resource: this,
      acceptanceToken: this.acceptanceToken,
      options,
    });
  }

  /** @internal */
  async assignInvitationAttribute(attribute: string, value: unknown): Promise<void> {
    const currentInvitation = await this.currentInvitation;
    if (currentInvitation == null) return;

    (currentInvitation as unknown as Options)[attribute] = value;
    if (currentInvitation.isPersisted()) {
      await currentInvitation.saveBang();
      this.resetDeviseInvitationAssociations();
    }
  }

  /** @internal */
  isBlockFromInvitation(this: InvitableRecord): Promise<boolean> {
    return this.isInvitationPending();
  }

  /** @internal */
  resetDeviseInvitationAssociations(): void {
    const self = this as unknown as Record<
      "deviseInvitations" | "pendingInvitations",
      { reset(): void }
    >;
    self.deviseInvitations.reset();
    self.pendingInvitations.reset();
  }

  /** @internal */
  async isInvitationPeriodValid(this: InvitableRecord): Promise<boolean | undefined> {
    return (await this.currentInvitation)?.isInvitationPeriodValid(
      (this.constructor as unknown as InvitableClass).inviteFor,
    );
  }

  /** @internal */
  async generateInvitationToken(): Promise<string> {
    const [raw, enc] = await (Devise.tokenGenerator as TokenGenerator).generate(
      DeviseInvitable.Invitation,
      "invitation_token",
    );
    this._rawInvitationToken = raw;
    (await this.currentInvitation)!.invitation_token = enc;
    return enc;
  }

  /** @internal */
  async generateInvitationTokenBang(this: InvitableRecord): Promise<boolean | undefined> {
    return ((await this.generateInvitationToken()) &&
      (await (await this.currentInvitation)!.saveBang())) as boolean | undefined;
  }

  /** @internal */
  async generateAcceptanceToken(this: InvitableRecord): Promise<string> {
    const currentInvitation = (await this.currentInvitation)!;
    return (this._acceptanceToken = AcceptanceToken.generate({
      invitation: currentInvitation,
      rawToken: this._rawInvitationToken!,
      inviteKey:
        presence(currentInvitation.inviteKeyForAcceptance) ??
        (this.constructor as unknown as InvitableClass).normalizedInviteKeys(this.attributes),
      invitationData: currentInvitation.invitationData,
    }));
  }

  /** @internal */
  async prepareInvitationDelivery(this: InvitableRecord): Promise<string> {
    if (this._rawInvitationToken == null) await this.generateInvitationTokenBang();
    if (this.acceptanceToken == null) await this.generateAcceptanceToken();
    return this.acceptanceToken!;
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  async sendInvitationNotificationNow(
    this: InvitableRecord,
    token: string,
    options: Options,
  ): Promise<unknown> {
    const message = rbFSend(
      this.deviseMailer(),
      "invitationInstructions",
      this,
      token,
      options,
    ) as {
      deliverNow(): Promise<unknown>;
    };
    return await message.deliverNow();
  }

  /** @internal */
  isNewRecordAndRespondsTo(method: string): boolean {
    return (this as unknown as InvitableRecord).isNewRecord() && rbObjRespondTo(this, method);
  }

  /** @internal */
  async buildDeviseInvitation(
    this: InvitableRecord,
    invitedBy: InviterRecord | null,
  ): Promise<Invitation> {
    await DeviseInvitable.Invitation!.loadSchema();
    const klass = this.constructor as unknown as InvitableClass;
    const inviteKeyValues = klass.normalizedInviteKeys(this.attributes);
    const invitation = new DeviseInvitable.Invitation!({
      invitable_type: rbModName(klass.deviseInvitableBaseClass()),
      invite_key: {},
      invitedBy: invitedBy ?? this.invitedByForNextInvitation,
    });
    invitation.transientInviteKey = inviteKeyValues;
    return invitation;
  }

  /** @internal */
  async resolveOtherInvitationsAfterAcceptanceBang(
    this: InvitableRecord,
    time: Time,
  ): Promise<void> {
    if ((this.constructor as unknown as InvitableClass).supersedeOtherInvitationsOnAccept) {
      await this.supersedeOtherInvitationsBang(time);
    } else {
      await this.preserveOtherInvitationsBang();
    }
  }

  /** @internal */
  async supersedeOtherInvitationsBang(this: InvitableRecord, time: Time): Promise<void> {
    const invitations = await (this.constructor as unknown as InvitableClass).pendingInvitationsFor(
      this.attributes,
    );
    for (const invitation of invitations) {
      if (invitation.id === (await this.currentInvitation)!.id) continue;

      await invitation.updateBang({
        invitable: this,
        invitation_token: null,
        superseded_at: time,
        superseded_reason: "accepted_other_invitation",
      });
    }
  }

  /** @internal */
  async preserveOtherInvitationsBang(this: InvitableRecord): Promise<void> {
    for (const invitation of await (
      this.constructor as unknown as InvitableClass
    ).pendingInvitationsFor(this.attributes)) {
      const currentInvitation = (await this.currentInvitation)!;
      if (invitation.id === currentInvitation.id) continue;

      await invitation.setInvitable(this);
      if (currentInvitation.isProvisioning()) invitation.resource_created_at = null;
      await invitation.saveBang();
    }
  }

  /** @internal */
  async resolveInvitationsAfterRegistrationBang(this: InvitableRecord): Promise<void> {
    for (const invitation of await (
      this.constructor as unknown as InvitableClass
    ).pendingInvitationsFor(this.attributes)) {
      await invitation.updateBang({
        invitable: this,
        invitation_token: null,
        superseded_at: Time.now().utc(),
        superseded_reason: "registered",
      });
    }
    this.resetDeviseInvitationAssociations();
    this.registeringDirectly = false;
  }
}

export const ClassMethods = {
  deviseInvitableBaseClass(this: InvitableClass): InvitableClass {
    if (rbObjRespondTo(this, "baseClass")) {
      return this.baseClass;
    } else if (rbObjRespondTo(this, "rootClass")) {
      return this.rootClass;
    } else {
      return this;
    }
  },

  inviteKeyFields(this: InvitableClass): string[] {
    return Object.keys(this.inviteKey);
  },

  async _invite(
    this: InvitableClass,
    attributes: Attributes = {},
    invitedBy: InviterRecord | null = null,
    options: Options = {},
    block?: InvitableBlock,
  ): Promise<[InvitableRecord, unknown]> {
    const inviteKeyArray = this.inviteKeyFields();
    const skipInvitation = hashDelete(attributes, "skipInvitation") as boolean | null;
    const attributesHash: Options = {};
    for (const k of inviteKeyArray) {
      let attribute = hashDelete(attributes, k);
      if (this.stripWhitespaceKeys.includes(k)) attribute = strip(rbObjAsString(attribute));
      attributesHash[k] = attribute;
    }

    await this.ensureUniqueInviteKeyMatchBang(inviteKeyArray, attributesHash);
    const invitable = await this.findOrInitializeWithErrors(inviteKeyArray, attributesHash);
    invitable.assignAttributes(attributesHash);
    if (
      invitable.isPersisted() &&
      ((await invitable.isInvitationTaken()) || !this.resendInvitation)
    ) {
      for (const key of inviteKeyArray) {
        invitable.addTakenError(key);
      }
      return [invitable, null];
    }

    invitable.assignAttributes(attributes);
    if (skipInvitation != null) invitable.skipInvitation = skipInvitation;
    invitable.invitedByForNextInvitation = invitedBy;
    if (
      this.createResourceOnInvitation &&
      !(invitable.password != null || isPresent(invitable.encrypted_password))
    ) {
      invitable.password = this.randomPassword();
    }

    if (this.validateOnInvite && this.createResourceOnInvitation) await invitable.isValid();
    if (
      !this.createResourceOnInvitation &&
      !this.resendInvitation &&
      (await this.pendingInvitationsFor(attributesHash)).length > 0
    ) {
      for (const key of inviteKeyArray) invitable.addTakenError(key);
    } else if (invitable.isNewRecord()) {
      if (!this.validateOnInvite) invitable.clearErrorsOnValidKeys();
    }

    const resourceAttributeNames = keys(attributes) as string[];
    const changesBeforeBlock = invitable.changes.dup();
    if (block !== undefined) await block(invitable);
    if (!this.createResourceOnInvitation) {
      const blockAttributeNames: string[] = [];
      for (const [attribute, change] of invitable.changes) {
        if (!rbEqual(changesBeforeBlock.get(attribute), change)) {
          blockAttributeNames.push(attribute);
        }
      }
      const changedResourceAttributes = [
        ...new Set([...resourceAttributeNames, ...blockAttributeNames]),
      ].filter((name) => !inviteKeyArray.includes(name));
      if (changedResourceAttributes.length > 0) {
        throw new ResourceAttributesRequirePlaceholderError(
          `Cannot assign resource attributes (${changedResourceAttributes.join(", ")}) when ` +
            "create_resource_on_invitation is disabled",
        );
      }
    }
    let mail: unknown = null;
    if (invitable.errors.isEmpty()) {
      mail = await invitable.inviteBang(invitedBy, { ...options, validate: false });
    }
    return [invitable, mail];
  },

  async inviteBang(
    this: InvitableClass,
    attributes: Attributes = {},
    invitedBy: InviterRecord | null = null,
    options: Options = {},
    block?: InvitableBlock,
  ): Promise<InvitableRecord> {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- attributes may be a HashWithIndifferentAccess
    const attrHash = withIndifferentAccess(toH(attributes as Options));
    return (await this._invite(attrHash, invitedBy, options, block))[0];
  },

  async inviteMailBang(
    this: InvitableClass,
    attributes: Attributes = {},
    invitedBy: InviterRecord | null = null,
    options: Options = {},
    block?: InvitableBlock,
  ): Promise<unknown> {
    return (await this._invite(attributes, invitedBy, options, block)).at(-1);
  },

  async acceptInvitationBang(
    this: InvitableClass,
    attributes: Attributes = {},
  ): Promise<InvitableRecord> {
    const originalToken = hashDelete(attributes, "invitationToken") as string | null;
    const invitable = (await this.findByInvitationToken(originalToken, false))!;
    if (invitable.errors.isEmpty()) {
      if (await invitable.isResourcePreviouslyProvisioned()) {
        hashDelete(attributes, "password");
        hashDelete(attributes, "passwordConfirmation");
      }
      invitable.assignAttributes(attributes);
      await invitable.acceptInvitationBang();
    }
    return invitable;
  },

  async findByInvitationToken(
    this: InvitableClass,
    originalToken: string | null,
    onlyValid: boolean,
  ): Promise<InvitableRecord | null> {
    if (isBlank(originalToken)) {
      const invitable = new this();
      invitable.errors.add("invitationToken", ":blank");
      if (!onlyValid) return invitable;
      return null;
    }

    const [invitation, inviteKey] = await this.invitationAndKeyFromToken(originalToken!);
    const invitable = (await invitation?.invitable) ?? new this(inviteKey ?? {});
    if (invitation != null && isPresent(inviteKey)) invitable.assignAttributes(inviteKey);
    invitable._currentInvitation = invitation;
    if (invitation == null) {
      invitable.errors.add("invitationToken", ":invalid");
    } else if (!rtest(await invitable.isValidInvitation())) {
      invitable.errors.add("invitationToken", ":invalid");
    }
    return !(onlyValid && isPresent(invitable.errors)) ? invitable : null;
  },

  async pendingInvitationsFor(this: InvitableClass, attributes: Attributes): Promise<Invitation[]> {
    const keys = this.normalizedInviteKeys(attributes);
    const digest = DeviseInvitable.Invitation!.digestFor(
      rbModName(this.deviseInvitableBaseClass()),
      keys,
    );
    return await (
      DeviseInvitable.Invitation as unknown as {
        toAdapter(): { findAll(options: Options): Relation<Invitation> };
      }
    )
      .toAdapter()
      .findAll({
        conditions: {
          invitation_accepted_at: null,
          superseded_at: null,
          revoked_at: null,
          invitable_type: rbModName(this.deviseInvitableBaseClass()),
          invite_key_digest: digest,
        },
      })
      .toArray();
  },

  normalizedInviteKeys(this: InvitableClass, attributes: Attributes): Options {
    const keys: Options = {};
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- attributes may be a HashWithIndifferentAccess
    const attrHash = withIndifferentAccess(toH(attributes as Options));
    for (const [key, original] of attrHash.slice(...this.inviteKeyFields())) {
      let value = original;
      if (this.stripWhitespaceKeys.includes(key)) value = strip(rbObjAsString(value));
      if (typeof value === "string" && this.caseInsensitiveKeys.includes(key)) {
        value = value.toLowerCase();
      }
      keys[key] = value;
    }
    return keys;
  },

  beforeInvitationCreated(this: InvitableClass, ...args: unknown[]): void {
    this.setCallback("invitationCreated", "before", ...args);
  },

  afterInvitationCreated(this: InvitableClass, ...args: unknown[]): void {
    this.setCallback("invitationCreated", "after", ...args);
  },

  beforeInvitationAccepted(this: InvitableClass, ...args: unknown[]): void {
    this.setCallback("invitationAccepted", "before", ...args);
  },

  afterInvitationAccepted(this: InvitableClass, ...args: unknown[]): void {
    this.setCallback("invitationAccepted", "after", ...args);
  },

  setInvitedByClassName(this: { _invitedByClassName?: unknown }, value: unknown): void {
    DeviseInvitable.warnDeprecatedInvitedBySetting("invited_by_class_name");
    this._invitedByClassName = value;
  },

  setInvitedByForeignKey(this: { _invitedByForeignKey?: unknown }, value: unknown): void {
    DeviseInvitable.warnDeprecatedInvitedBySetting("invited_by_foreign_key");
    this._invitedByForeignKey = value;
  },

  /** @internal */
  async invitationAndKeyFromToken(
    this: InvitableClass,
    originalToken: string,
  ): Promise<[Invitation | null, Options | null]> {
    const payload = AcceptanceToken.decode(originalToken);
    if (payload == null) return await this.legacyInvitationAndKey(originalToken);
    if (payload.invitableType !== rbModName(this.deviseInvitableBaseClass())) return [null, null];

    const invitationToken = (Devise.tokenGenerator as TokenGenerator).digest(
      this,
      "invitation_token",
      payload.rawToken,
    );
    let invitation = await (
      DeviseInvitable.Invitation as unknown as {
        toAdapter(): { findFirst(options: Options): Promise<Invitation | null> };
      }
    )
      .toAdapter()
      .findFirst({
        id: payload.invitationId,
        invitable_type: rbModName(this.deviseInvitableBaseClass()),
        invitation_token: invitationToken,
      });
    if (invitation != null) invitation.invitationData = payload.invitationData ?? {};
    const inviteKey = this.normalizedInviteKeys(payload.inviteKey ?? {});
    const expectedDigest = DeviseInvitable.Invitation!.digestFor(
      rbModName(this.deviseInvitableBaseClass()),
      inviteKey,
    );
    if (!(
      invitation != null &&
      SecurityUtils.secureCompare(invitation.invite_key_digest!, expectedDigest)
    )) {
      invitation = null;
    }
    return [invitation, inviteKey];
  },

  /** @internal */
  async legacyInvitationAndKey(
    this: InvitableClass,
    originalToken: string,
  ): Promise<[Invitation | null, Options | null]> {
    const invitationToken = (Devise.tokenGenerator as TokenGenerator).digest(
      this,
      "invitation_token",
      originalToken,
    );
    const invitation = await (
      DeviseInvitable.Invitation as unknown as {
        toAdapter(): { findFirst(options: Options): Promise<Invitation | null> };
      }
    )
      .toAdapter()
      .findFirst({
        invitable_type: rbModName(this.deviseInvitableBaseClass()),
        invitation_token: invitationToken,
      });
    return [invitation, invitation?.inviteKey ?? null];
  },

  /** @internal */
  async ensureUniqueInviteKeyMatchBang(
    this: InvitableClass,
    requiredAttributes: string[],
    attributes: Attributes,
  ): Promise<void> {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- attributes may be a HashWithIndifferentAccess
    let filteredAttributes: Attributes = withIndifferentAccess(toH(attributes as Options))
      .slice(...requiredAttributes)
      .deleteIf((_key, value) => isBlank(value));
    if (filteredAttributes.size !== requiredAttributes.length) return;

    filteredAttributes = this.deviseParameterFilter().filter(filteredAttributes);
    const matches = await this.toAdapter()
      .findAll({ conditions: filteredAttributes, limit: 2 })
      .toArray();
    if (!(matches.length > 1)) return;

    throw new AmbiguousInviteKeyError(
      `Invite key matches multiple ${rbModName(this.deviseInvitableBaseClass())} records`,
    );
  },

  /** @internal */
  randomPassword(this: InvitableClass): string {
    const length = rbObjRespondTo(this, "passwordLength")
      ? this.passwordLength
      : Devise.passwordLength;

    const prefix = "aA1!";
    return prefix + Devise.friendlyToken(length.last() - prefix.length);
  },
};

Devise.Models!.config(ClassMethods, "inviteFor");
Devise.Models!.config(ClassMethods, "validateOnInvite");
Devise.Models!.config(ClassMethods, "invitationLimit");
Devise.Models!.config(ClassMethods, "inviteKey");
Devise.Models!.config(ClassMethods, "resendInvitation");
Devise.Models!.config(ClassMethods, "invitedByClassName");
Devise.Models!.config(ClassMethods, "invitedByForeignKey");
Devise.Models!.config(ClassMethods, "invitedByCounterCache");
Devise.Models!.config(ClassMethods, "allowInsecureSignInAfterAccept");
Devise.Models!.config(ClassMethods, "requirePasswordOnAccepting");
Devise.Models!.config(ClassMethods, "createResourceOnInvitation");
Devise.Models!.config(ClassMethods, "storeInviteKeysUntilDelivery");
Devise.Models!.config(ClassMethods, "deliverInvitationLater");
Devise.Models!.config(ClassMethods, "supersedeOtherInvitationsOnAccept");

defineAccessorHalf(ClassMethods, "invitedByClassName", {
  set: ClassMethods.setInvitedByClassName,
});
defineAccessorHalf(ClassMethods, "invitedByForeignKey", {
  set: ClassMethods.setInvitedByForeignKey,
});

extend(Invitable, Concern);
Object.defineProperty(Invitable, "ClassMethods", { value: ClassMethods });
Concern.included.call(Invitable, null, function (this: typeof Base & InvitableClass) {
  include(this, Inviter);
  this.hasMany("deviseInvitations", {
    as: "invitable",
    className: "DeviseInvitable::Invitation",
    dependent: "nullify",
    autosave: true,
  });
  this.hasMany(
    "pendingInvitations",
    function (this: Relation<Invitation>) {
      return (this as InvitationsProxy).pending().provisioning();
    },
    {
      as: "invitable",
      className: "DeviseInvitable::Invitation",
      foreignKey: "invitable_id",
      inverseOf: false,
    },
  );
  extend(this, Callbacks);
  this.defineModelCallbacks("invitationCreated");
  this.defineModelCallbacks("invitationAccepted");
  this.afterSave(":resolveInvitationsAfterRegistrationBang", { if: ":registeringDirectly" });

  if (rbClassInheritedP(this, Base)) {
    this.scope("createdByInvite", function (this: Relation<Base> & InvitableClass) {
      const invitationIds = DeviseInvitable.Invitation!.provisioning()
        .where({ invitable_type: rbModName(this.deviseInvitableBaseClass()) })
        .select("invitable_id");
      return this.where({ id: invitationIds });
    });
    this.scope("invitationNotAccepted", function (this: Relation<Base> & InvitableClass) {
      const invitationIds = DeviseInvitable.Invitation!.pending()
        .provisioning()
        .where({ invitable_type: rbModName(this.deviseInvitableBaseClass()) })
        .select("invitable_id");
      return this.where({ id: invitationIds });
    });
    this.scope("invitationAccepted", function (this: Relation<Base> & InvitableClass) {
      const invitationIds = DeviseInvitable.Invitation!.accepted()
        .where({ invitable_type: rbModName(this.deviseInvitableBaseClass()) })
        .select("invitable_id");
      return this.where({ id: invitationIds });
    });
    this.scope("noActiveInvitation", function (this: Relation<Base> & InvitableClass) {
      const invitationIds = DeviseInvitable.Invitation!.pending()
        .where({ invitable_type: rbModName(this.deviseInvitableBaseClass()) })
        .where()
        .not({ invitable_id: null })
        .select("invitable_id");
      return this.where().not({ id: invitationIds });
    });

    const callbacks = [
      "beforeInvitationCreated",
      "afterInvitationCreated",
      "beforeInvitationAccepted",
      "afterInvitationAccepted",
    ];

    for (const callbackMethod of callbacks) {
      rbFSend(this, callbackMethod);
    }
  }
});

Devise.Models!.Invitable = Invitable;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface Invitable extends DeviseInvitable.Inviter {
        get skipInvitation(): boolean | null;
        set skipInvitation(value: boolean | null);
        get completingInvite(): boolean | null;
        set completingInvite(value: boolean | null);
        get registeringDirectly(): boolean | null;
        set registeringDirectly(value: boolean | null);
        get invitedByForNextInvitation(): InviterModel | null;
        set invitedByForNextInvitation(value: InviterModel | null);
        get deviseInvitations(): InvitationsProxy;
        get pendingInvitations(): InvitationsProxy;
        get acceptanceToken(): string | null;
        get currentInvitation(): MaybePromise<Invitation | null>;
        get invitationToken(): MaybePromise<string | null>;
        setInvitationToken(value: string | null): Promise<void>;
        get rawInvitationToken(): string | null;
        get invitationCreatedAt(): MaybePromise<Time | null>;
        setInvitationCreatedAt(value: unknown): Promise<void>;
        get invitationSentAt(): MaybePromise<Time | null>;
        setInvitationSentAt(value: unknown): Promise<void>;
        get invitationAcceptedAt(): MaybePromise<Time | null>;
        setInvitationAcceptedAt(value: unknown): Promise<void>;
        get invitedBy(): MaybePromise<InviterModel | null>;
        setInvitedBy(value: InviterModel | null): Promise<void>;
        /** @returnsUnknown PERMANENT */
        get invitedById(): unknown;
        get invitedByType(): MaybePromise<string | null>;
        acceptInvitation(): Promise<void>;
        acceptInvitationBang(): Promise<boolean | null>;
        rollbackAcceptedInvitation(previousConfirmedAt?: Time | null): Promise<void>;
        isCreatedByInvite(): Promise<boolean>;
        isResourcePreviouslyProvisioned(): Promise<boolean>;
        isAcceptedInvitationForProvisionedResource(): boolean;
        isInvitationPending(): Promise<boolean>;
        isInvitedToSignUp(): Promise<boolean>;
        isAcceptingInvitation(): boolean;
        isInvitationAccepted(): Promise<boolean>;
        isAcceptedOrNotInvited(): Promise<boolean>;
        /** @returnsUnknown PERMANENT */
        inviteBang(
          invitedBy?: InviterModel | null,
          options?: Options,
          block?: (invitable: this) => unknown,
        ): Promise<unknown>;
        isValidInvitation(): Promise<boolean | undefined>;
        isValidPassword(password: string | null): boolean | null | Promise<boolean | null>;
        isActiveForAuthentication(): boolean | null | Promise<boolean | null>;
        inactiveMessage(): string | Promise<string>;
        isSendPasswordChangeNotification(): boolean;
        isPasswordRequired(): boolean | Promise<boolean>;
        unauthenticatedMessage(): string | Promise<string>;
        clearResetPasswordToken(): void | Promise<void>;
        clearErrorsOnValidKeys(): void;
        /** @returnsUnknown PERMANENT */
        deliverInvitation(options?: Options): Promise<unknown>;
        get encryptedInvitationToken(): MaybePromise<string | null>;
        isConfirmationRequiredForInvited(): boolean;
        invitationDueAt(): Promise<Time | null>;
        addTakenError(key: string): void;
        isInvitationTaken(): Promise<boolean>;
        revokeInvitationBang(): Promise<Base | false | null>;
        isDeviseInvitableAssociationLoaded(association: InvitationsProxy): boolean;
        /** @returnsUnknown PERMANENT */
        enqueueInvitationDelivery(options: Options): Promise<unknown>;
        assignInvitationAttribute(attribute: string, value: unknown): Promise<void>;
        isBlockFromInvitation(): Promise<boolean>;
        resetDeviseInvitationAssociations(): void;
        isInvitationPeriodValid(): Promise<boolean | undefined>;
        generateInvitationToken(): Promise<string>;
        generateInvitationTokenBang(): Promise<boolean | undefined>;
        generateAcceptanceToken(): Promise<string>;
        prepareInvitationDelivery(): Promise<string>;
        /** @returnsUnknown PERMANENT */
        sendInvitationNotificationNow(token: string, options: Options): Promise<unknown>;
        isNewRecordAndRespondsTo(method: string): boolean;
        buildDeviseInvitation(invitedBy: InviterModel | null): Promise<Invitation>;
        resolveOtherInvitationsAfterAcceptanceBang(time: Time): Promise<void>;
        supersedeOtherInvitationsBang(time: Time): Promise<void>;
        preserveOtherInvitationsBang(): Promise<void>;
        resolveInvitationsAfterRegistrationBang(): Promise<void>;
      }

      namespace Invitable {
        interface ClassMethods extends Pick<
          InvitableClass,
          | "inviteFor"
          | "validateOnInvite"
          | "invitationLimit"
          | "inviteKey"
          | "resendInvitation"
          | "requirePasswordOnAccepting"
          | "createResourceOnInvitation"
          | "storeInviteKeysUntilDelivery"
          | "deliverInvitationLater"
          | "supersedeOtherInvitationsOnAccept"
          | "inviteKeyFields"
          | "pendingInvitationsFor"
          | "normalizedInviteKeys"
          | "invitationAndKeyFromToken"
          | "legacyInvitationAndKey"
          | "ensureUniqueInviteKeyMatchBang"
          | "randomPassword"
        > {
          invitedByClassName: string | null;
          invitedByForeignKey: string | null;
          invitedByCounterCache: string | null;
          allowInsecureSignInAfterAccept: boolean;
          deviseInvitableBaseClass(): ModelClass<Base>;
          _invite<T>(
            this: ModelClass<T>,
            attributes?: Attributes,
            invitedBy?: InviterModel | null,
            options?: Options,
            block?: (invitable: T) => unknown,
          ): Promise<[T, unknown]>;
          inviteBang<T>(
            this: ModelClass<T>,
            attributes?: Attributes,
            invitedBy?: InviterModel | null,
            options?: Options,
            block?: (invitable: T) => unknown,
          ): Promise<T>;
          /** @returnsUnknown PERMANENT */
          inviteMailBang<T>(
            this: ModelClass<T>,
            attributes?: Attributes,
            invitedBy?: InviterModel | null,
            options?: Options,
            block?: (invitable: T) => unknown,
          ): Promise<unknown>;
          acceptInvitationBang<T>(this: ModelClass<T>, attributes?: Attributes): Promise<T>;
          findByInvitationToken<T>(
            this: ModelClass<T>,
            originalToken: string | null,
            onlyValid: boolean,
          ): Promise<T | null>;
          beforeInvitationCreated(...args: unknown[]): void;
          aroundInvitationCreated(...args: unknown[]): void;
          afterInvitationCreated(...args: unknown[]): void;
          beforeInvitationAccepted(...args: unknown[]): void;
          aroundInvitationAccepted(...args: unknown[]): void;
          afterInvitationAccepted(...args: unknown[]): void;
          setInvitedByClassName(value: unknown): void;
          setInvitedByForeignKey(value: unknown): void;
          createdByInvite<T extends Base>(this: ModelClass<T>): Relation<T>;
          invitationNotAccepted<T extends Base>(this: ModelClass<T>): Relation<T>;
          invitationAccepted<T extends Base>(this: ModelClass<T>): Relation<T>;
          noActiveInvitation<T extends Base>(this: ModelClass<T>): Relation<T>;
        }
      }
    }
  }
}

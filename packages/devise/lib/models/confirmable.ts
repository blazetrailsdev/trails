import type { Base } from "@blazetrails/activerecord";
import {
  Concern,
  days,
  extend,
  isBlank,
  isPresent,
  withIndifferentAccess,
  type Duration,
} from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { classModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { ModelClass } from "../models.js";
import { Devise } from "../namespaces.js";
import "../modules.js";

type Attributes = Record<string, unknown>;
type Callback = (callback: string, options: { if: string; on?: string }) => void;

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

export type ConfirmableRecord = Base &
  Omit<Confirmable, Overridden> & {
    email: string | null;
    unconfirmed_email: string | null;
    confirmation_token: string | null;
    confirmed_at: Time | null;
    confirmation_sent_at: Time | null;
    deviseEmailInDatabase: string | null;
    isDeviseWillSaveChangeToEmail(): boolean;
    deviseUnconfirmedEmailWillChangeBang(): unknown;
    sendDeviseNotification(notification: string, ...args: unknown[]): Promise<unknown>;
  };

interface ConfirmableClass {
  new (): ConfirmableRecord;
  allowUnconfirmedAccessFor: Duration | null;
  confirmationKeys: string[];
  reconfirmable: boolean;
  confirmWithin: Duration | null;
  sendEmailChangedNotification: boolean;
  beforeCreate: Callback;
  afterCreate: Callback;
  afterUpdate: Callback;
  beforeUpdate: Callback;
  afterCommit: Callback;
  findByUnconfirmedEmailWithErrors(attributes?: unknown): Promise<ConfirmableRecord>;
  findOrInitializeWithErrors(
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ): Promise<ConfirmableRecord>;
  findOrInitializeWithErrorBy(
    attribute: string,
    value: unknown,
    error?: string,
  ): Promise<ConfirmableRecord>;
  findFirstByAuthConditions(taintedConditions: Attributes): Promise<ConfirmableRecord | null>;
}

interface TokenDigester {
  digest(klass: unknown, column: string, value: unknown): string | false;
}

export const ClassMethods = {
  async sendConfirmationInstructions(
    this: ConfirmableClass,
    attributes: unknown = {},
  ): Promise<ConfirmableRecord> {
    let confirmable: ConfirmableRecord | null = null;
    if (this.reconfirmable) confirmable = await this.findByUnconfirmedEmailWithErrors(attributes);
    if (!(confirmable != null && confirmable.isPersisted())) {
      confirmable = await this.findOrInitializeWithErrors(
        this.confirmationKeys,
        attributes,
        ":not_found",
      );
    }
    if (confirmable.isPersisted()) await confirmable.resendConfirmationInstructions();
    return confirmable;
  },

  async confirmByToken(
    this: ConfirmableClass,
    confirmationToken: string | null,
  ): Promise<ConfirmableRecord> {
    if (isBlank(confirmationToken)) {
      const confirmable = new this();
      confirmable.errors.add("confirmation_token", ":blank");
      return confirmable;
    }

    let confirmable = await this.findFirstByAuthConditions({
      confirmation_token: confirmationToken,
    });

    if (confirmable == null) {
      const confirmationDigest = (Devise.tokenGenerator as TokenDigester).digest(
        this,
        "confirmation_token",
        confirmationToken,
      );
      confirmable = await this.findOrInitializeWithErrorBy(
        "confirmation_token",
        confirmationDigest,
      );
    }

    if (confirmable.isPersisted()) await confirmable.confirm();
    return confirmable;
  },

  findByUnconfirmedEmailWithErrors(
    this: ConfirmableClass,
    attributes: unknown = {},
  ): Promise<ConfirmableRecord> {
    if (rbObjRespondTo(attributes, "permit")) {
      attributes = (
        attributes as {
          slice(...keys: string[]): { permitBang(): { toH(): Attributes } };
        }
      )
        .slice(...this.confirmationKeys)
        .permitBang()
        .toH();
    }

    const unconfirmedRequiredAttributes = this.confirmationKeys.map((k) =>
      k === "email" ? "unconfirmed_email" : k,
    );
    const unconfirmedAttributes = withIndifferentAccess(attributes as Attributes);
    hashAset(
      unconfirmedAttributes,
      "unconfirmed_email",
      hashDelete(unconfirmedAttributes, "email"),
    );
    return this.findOrInitializeWithErrors(
      unconfirmedRequiredAttributes,
      unconfirmedAttributes,
      ":not_found",
    );
  },
};
Devise.Models!.config(
  ClassMethods,
  "allowUnconfirmedAccessFor",
  "confirmationKeys",
  "reconfirmable",
  "confirmWithin",
);

export class Confirmable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  /** @internal */
  declare _bypassConfirmationPostpone?: boolean;
  /** @internal */
  declare _skipReconfirmationInCallback?: boolean;
  /** @internal */
  declare _reconfirmationRequired?: boolean;
  /** @internal */
  declare _skipConfirmationNotification?: boolean;
  /** @internal */
  declare _rawConfirmationToken?: string | null;

  static requiredFields(klass: { reconfirmable: boolean }): string[] {
    const requiredMethods = ["confirmation_token", "confirmed_at", "confirmation_sent_at"];
    if (klass.reconfirmable) requiredMethods.push("unconfirmed_email");
    return requiredMethods;
  }

  confirm(
    this: ConfirmableRecord,
    args: { ensureValid?: boolean } = {},
  ): Promise<boolean | undefined> {
    return this.pendingAnyConfirmation(async () => {
      if (this.isConfirmationPeriodExpired()) {
        this.errors.add("email", ":confirmation_period_expired", {
          period: Devise.TimeInflector!.timeAgoInWords(
            (this.constructor as unknown as ConfirmableClass).confirmWithin!.ago(),
          ),
        });
        return false;
      }

      this.confirmed_at = Time.now().utc();

      let saved;
      if (this.isPendingReconfirmation()) {
        this.skipReconfirmationBang();
        this.email = this.unconfirmed_email;
        this.unconfirmed_email = null;

        saved = await this.save({ validate: true });
      } else {
        saved = await this.save({ validate: args.ensureValid === true });
      }

      if (saved) await this.afterConfirmation();
      return saved;
    });
  }

  isConfirmed(this: ConfirmableRecord): boolean {
    return this.confirmed_at != null;
  }

  isPendingReconfirmation(this: ConfirmableRecord): boolean {
    return (
      (this.constructor as unknown as ConfirmableClass).reconfirmable &&
      isPresent(this.unconfirmed_email)
    );
  }

  async sendConfirmationInstructions(this: ConfirmableRecord): Promise<void> {
    if (this._rawConfirmationToken == null) {
      await this.generateConfirmationTokenBang();
    }

    const opts = this.isPendingReconfirmation() ? { to: this.unconfirmed_email } : {};
    await this.sendDeviseNotification("confirmationInstructions", this._rawConfirmationToken, opts);
  }

  async sendReconfirmationInstructions(this: ConfirmableRecord): Promise<void> {
    this._reconfirmationRequired = false;

    if (!this._skipConfirmationNotification) {
      await this.sendConfirmationInstructions();
    }
  }

  resendConfirmationInstructions(this: ConfirmableRecord): Promise<void | false> {
    return this.pendingAnyConfirmation(() => this.sendConfirmationInstructions());
  }

  async isActiveForAuthentication(this: ConfirmableRecord): Promise<boolean | null> {
    const active = await rbCallSuper(this, Confirmable.prototype.isActiveForAuthentication);
    return (
      active != null &&
      active !== false &&
      (!this.isConfirmationRequired() || this.isConfirmed() || this.isConfirmationPeriodValid())
    );
  }

  async inactiveMessage(this: ConfirmableRecord): Promise<string> {
    return !this.isConfirmed()
      ? ":unconfirmed"
      : ((await rbCallSuper(this, Confirmable.prototype.inactiveMessage)) as string);
  }

  skipConfirmationBang(this: ConfirmableRecord): void {
    this.confirmed_at = Time.now().utc();
  }

  skipConfirmationNotificationBang(): void {
    this._skipConfirmationNotification = true;
  }

  skipReconfirmationBang(): void {
    this._bypassConfirmationPostpone = true;
  }

  /** @internal */
  skipReconfirmationInCallbackBang(): void {
    this._skipReconfirmationInCallback = true;
  }

  /** @internal */
  sendOnCreateConfirmationInstructions(this: ConfirmableRecord): Promise<void> {
    return this.sendConfirmationInstructions();
  }

  /** @internal */
  isConfirmationRequired(this: ConfirmableRecord): boolean {
    return !this.isConfirmed();
  }

  /** @internal */
  isConfirmationPeriodValid(this: ConfirmableRecord): boolean | null {
    const allowUnconfirmedAccessFor = (this.constructor as unknown as ConfirmableClass)
      .allowUnconfirmedAccessFor;
    if (allowUnconfirmedAccessFor == null) return true;
    if (allowUnconfirmedAccessFor.equals(days(0))) return false;

    return (
      this.confirmation_sent_at &&
      cmp(this.confirmation_sent_at.utc(), allowUnconfirmedAccessFor.ago())! >= 0
    );
  }

  /** @internal */
  isConfirmationPeriodExpired(this: ConfirmableRecord): boolean | null {
    const confirmWithin = (this.constructor as unknown as ConfirmableClass).confirmWithin;
    return (
      confirmWithin &&
      this.confirmation_sent_at &&
      cmp(Time.now().utc(), confirmWithin.since(this.confirmation_sent_at.utc()))! > 0
    );
  }

  /** @internal */
  async pendingAnyConfirmation<T>(
    this: ConfirmableRecord,
    block: () => T | Promise<T>,
  ): Promise<T | false> {
    if (!this.isConfirmed() || this.isPendingReconfirmation()) {
      return await block();
    } else {
      this.errors.add("email", ":already_confirmed");
      return false;
    }
  }

  /** @internal */
  generateConfirmationToken(this: ConfirmableRecord): string | Time {
    if (this.confirmation_token != null && !this.isConfirmationPeriodExpired()) {
      return (this._rawConfirmationToken = this.confirmation_token);
    } else {
      this.confirmation_token = this._rawConfirmationToken = Devise.friendlyToken();
      return (this.confirmation_sent_at = Time.now().utc());
    }
  }

  /** @internal */
  async generateConfirmationTokenBang(this: ConfirmableRecord): Promise<boolean | undefined> {
    const generated = this.generateConfirmationToken();
    return generated != null ? await this.save({ validate: false }) : generated;
  }

  /** @internal */
  postponeEmailChangeUntilConfirmationAndRegenerateConfirmationToken(
    this: ConfirmableRecord,
  ): void {
    this._reconfirmationRequired = true;
    this.deviseUnconfirmedEmailWillChangeBang();
    this.unconfirmed_email = this.email;
    this.email = this.deviseEmailInDatabase;
    this.confirmation_token = null;
    this.generateConfirmationToken();
  }

  /** @internal */
  isPostponeEmailChange(this: ConfirmableRecord): boolean {
    const postpone =
      (this.constructor as unknown as ConfirmableClass).reconfirmable &&
      this.isDeviseWillSaveChangeToEmail() &&
      !this._bypassConfirmationPostpone &&
      isPresent(this.email) &&
      (!this._skipReconfirmationInCallback || this.deviseEmailInDatabase != null);
    this._bypassConfirmationPostpone = false;
    return postpone;
  }

  /** @internal */
  isReconfirmationRequired(this: ConfirmableRecord): boolean | undefined {
    return (
      (this.constructor as unknown as ConfirmableClass).reconfirmable &&
      this._reconfirmationRequired &&
      (isPresent(this.email) || isPresent(this.unconfirmed_email))
    );
  }

  /** @internal */
  isSendConfirmationNotification(this: ConfirmableRecord): boolean {
    return (
      this.isConfirmationRequired() && !this._skipConfirmationNotification && isPresent(this.email)
    );
  }

  /** @internal */
  isSendEmailChangedNotification(this: ConfirmableRecord): boolean | undefined {
    if ((this.constructor as unknown as ConfirmableClass).reconfirmable) {
      return (
        (this.constructor as unknown as ConfirmableClass).sendEmailChangedNotification &&
        this.isReconfirmationRequired()
      );
    } else {
      return rbCallSuper(this, Confirmable.prototype.isSendEmailChangedNotification) as boolean;
    }
  }

  /** @internal */
  afterConfirmation(): void | Promise<void> {}
}

extend(Confirmable, Concern);
Object.defineProperty(Confirmable, "ClassMethods", { value: ClassMethods });
Concern.included.call(Confirmable, null, function (this: ConfirmableClass) {
  this.beforeCreate(":generateConfirmationToken", { if: ":isConfirmationRequired" });
  this.afterCreate(":skipReconfirmationInCallbackBang", { if: ":isSendConfirmationNotification" });
  if (Devise.Orm!.isActiveRecord(this)) {
    this.afterCommit(":sendOnCreateConfirmationInstructions", {
      on: "create",
      if: ":isSendConfirmationNotification",
    });
    this.afterCommit(":sendReconfirmationInstructions", {
      on: "update",
      if: ":isReconfirmationRequired",
    });
  } else {
    this.afterCreate(":sendOnCreateConfirmationInstructions", {
      if: ":isSendConfirmationNotification",
    });
    this.afterUpdate(":sendReconfirmationInstructions", { if: ":isReconfirmationRequired" });
  }
  this.beforeUpdate(":postponeEmailChangeUntilConfirmationAndRegenerateConfirmationToken", {
    if: ":isPostponeEmailChange",
  });
});

Devise.Models!.Confirmable = Confirmable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Confirmable {
        confirm(args?: { ensureValid?: boolean }): Promise<boolean | undefined>;
        isConfirmed(): boolean;
        isPendingReconfirmation(): boolean;
        sendConfirmationInstructions(): Promise<void>;
        sendReconfirmationInstructions(): Promise<void>;
        resendConfirmationInstructions(): Promise<void | false>;
        isActiveForAuthentication(): boolean | null | Promise<boolean | null>;
        inactiveMessage(): string | Promise<string>;
        skipConfirmationBang(): void;
        skipConfirmationNotificationBang(): void;
        skipReconfirmationBang(): void;
        skipReconfirmationInCallbackBang(): void;
        sendOnCreateConfirmationInstructions(): Promise<void>;
        isConfirmationRequired(): boolean;
        isConfirmationPeriodValid(): boolean | null;
        isConfirmationPeriodExpired(): boolean | null;
        pendingAnyConfirmation<T>(block: () => T | Promise<T>): Promise<T | false>;
        generateConfirmationToken(): string | Time;
        generateConfirmationTokenBang(): Promise<boolean | undefined>;
        postponeEmailChangeUntilConfirmationAndRegenerateConfirmationToken(): void;
        isPostponeEmailChange(): boolean;
        isReconfirmationRequired(): boolean | undefined;
        isSendConfirmationNotification(): boolean;
        isSendEmailChangedNotification(): boolean | undefined;
        afterConfirmation(): void | Promise<void>;
      }

      namespace Confirmable {
        interface ClassMethods extends Pick<
          ConfirmableClass,
          "allowUnconfirmedAccessFor" | "confirmationKeys" | "reconfirmable" | "confirmWithin"
        > {
          sendConfirmationInstructions<T>(this: ModelClass<T>, attributes?: unknown): Promise<T>;
          confirmByToken<T>(this: ModelClass<T>, confirmationToken: string | null): Promise<T>;
          findByUnconfirmedEmailWithErrors<T>(
            this: ModelClass<T>,
            attributes?: unknown,
          ): Promise<T>;
        }
      }
    }
  }
}

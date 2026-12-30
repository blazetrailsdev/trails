import type { Base } from "@blazetrails/activerecord";
import { Concern, delegate, extend, type Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { classModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { ModelClass } from "../models.js";
import { Devise } from "../namespaces.js";
import "../modules.js";
import "../hooks/lockable.js";

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

type LockableRecord = Base &
  Omit<Lockable, Overridden> & {
    locked_at: Time | null;
    failed_attempts: number | null;
    unlock_token: string | null;
    sendDeviseNotification(notification: string, ...args: unknown[]): Promise<unknown>;
  };

export interface LockableClass {
  maximumAttempts: number;
  lockStrategy: string;
  unlockStrategy: string;
  unlockIn: Duration;
  unlockKeys: string[];
  lastAttemptWarning: boolean;
  isUnlockStrategyEnabled(strategy: string): boolean;
  isLockStrategyEnabled(strategy: string): boolean;
  incrementCounter(counterName: string, id: unknown): Promise<unknown>;
  findOrInitializeWithErrors(
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ): Promise<LockableRecord>;
  findOrInitializeWithErrorBy(
    attribute: string,
    value: unknown,
    error?: string,
  ): Promise<LockableRecord>;
}

interface TokenGenerator {
  digest(klass: unknown, column: string, value: unknown): string | false;
  generate(klass: unknown, column: string): Promise<[string, string]>;
}

export const BOTH_STRATEGIES = ["time", "email"];

export const ClassMethods = {
  async sendUnlockInstructions(
    this: LockableClass,
    attributes: unknown = {},
  ): Promise<LockableRecord> {
    const lockable = await this.findOrInitializeWithErrors(
      this.unlockKeys,
      attributes,
      ":not_found",
    );
    if (lockable.isPersisted()) await lockable.resendUnlockInstructions();
    return lockable;
  },

  async unlockAccessByToken(
    this: LockableClass,
    unlockToken: string | false | null,
  ): Promise<LockableRecord> {
    const originalToken = unlockToken as string | null;
    unlockToken = (Devise.tokenGenerator as TokenGenerator).digest(
      this,
      "unlock_token",
      unlockToken,
    );

    const lockable = await this.findOrInitializeWithErrorBy("unlock_token", unlockToken);
    if (lockable.isPersisted()) await lockable.unlockAccessBang();
    lockable.unlock_token = originalToken;
    return lockable;
  },

  isUnlockStrategyEnabled(this: LockableClass, strategy: string): boolean {
    return (
      this.unlockStrategy === strategy ||
      (this.unlockStrategy === "both" && BOTH_STRATEGIES.includes(strategy))
    );
  },

  isLockStrategyEnabled(this: LockableClass, strategy: string): boolean {
    return this.lockStrategy === strategy;
  },
};
Object.defineProperty(ClassMethods, "BOTH_STRATEGIES", { value: BOTH_STRATEGIES });
Devise.Models!.config(
  ClassMethods,
  "maximumAttempts",
  "lockStrategy",
  "unlockStrategy",
  "unlockIn",
  "unlockKeys",
  "lastAttemptWarning",
);

export class Lockable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  declare isLockStrategyEnabled: (strategy: string) => boolean;
  declare isUnlockStrategyEnabled: (strategy: string) => boolean;

  static requiredFields(klass: LockableClass): string[] {
    const attributes: string[] = [];
    if (klass.isLockStrategyEnabled("failedAttempts")) attributes.push("failed_attempts");
    if (klass.isUnlockStrategyEnabled("time")) attributes.push("locked_at");
    if (klass.isUnlockStrategyEnabled("email")) attributes.push("unlock_token");
    return attributes;
  }

  async lockAccessBang(
    this: LockableRecord,
    opts: { sendInstructions?: boolean } = {},
  ): Promise<string | boolean | undefined> {
    this.locked_at = Time.now().utc();

    if (
      this.isUnlockStrategyEnabled("email") &&
      (Object.hasOwn(opts, "sendInstructions") ? opts.sendInstructions : true)
    ) {
      return await this.sendUnlockInstructions();
    } else {
      return await this.save({ validate: false });
    }
  }

  async unlockAccessBang(this: LockableRecord): Promise<boolean | undefined> {
    this.locked_at = null;
    if (rbObjRespondTo(this, "failed_attempts=")) this.failed_attempts = 0;
    if (rbObjRespondTo(this, "unlock_token=")) this.unlock_token = null;
    return await this.save({ validate: false });
  }

  async resetFailedAttemptsBang(this: LockableRecord): Promise<boolean | null | undefined> {
    if (rbObjRespondTo(this, "failed_attempts") && Math.trunc(this.failed_attempts ?? 0) !== 0) {
      this.failed_attempts = 0;
      return await this.save({ validate: false });
    }
    return null;
  }

  isAccessLocked(this: LockableRecord): boolean {
    return this.locked_at != null && !this.isLockExpired();
  }

  /** @missingRailsName class — PERMANENT */
  async sendUnlockInstructions(this: LockableRecord): Promise<string> {
    const [raw, enc] = await (Devise.tokenGenerator as TokenGenerator).generate(
      this.constructor,
      "unlock_token",
    );
    this.unlock_token = enc;
    await this.save({ validate: false });
    await this.sendDeviseNotification("unlockInstructions", raw, {});
    return raw;
  }

  resendUnlockInstructions(this: LockableRecord): Promise<string | false> {
    return this.ifAccessLocked(() => this.sendUnlockInstructions());
  }

  async isActiveForAuthentication(this: LockableRecord): Promise<boolean> {
    const active = await rbCallSuper(this, Lockable.prototype.isActiveForAuthentication);
    return active != null && active !== false && !this.isAccessLocked();
  }

  async inactiveMessage(this: LockableRecord): Promise<string> {
    return this.isAccessLocked()
      ? ":locked"
      : ((await rbCallSuper(this, Lockable.prototype.inactiveMessage)) as string);
  }

  /** @returnsUnknown PERMANENT */
  async isValidForAuthentication(this: LockableRecord, block?: () => unknown): Promise<unknown> {
    if (!(this.isPersisted() && this.isLockStrategyEnabled("failedAttempts"))) {
      return await rbCallSuper(this, Lockable.prototype.isValidForAuthentication, block);
    }

    if (this.isLockExpired()) await this.unlockAccessBang();

    const valid = await rbCallSuper(this, Lockable.prototype.isValidForAuthentication, block);
    if (valid != null && valid !== false && !this.isAccessLocked()) {
      return true;
    } else {
      await this.incrementFailedAttempts();
      if (this.isAttemptsExceeded()) {
        if (!this.isAccessLocked()) await this.lockAccessBang();
      } else {
        await this.save({ validate: false });
      }
      return false;
    }
  }

  async incrementFailedAttempts(this: LockableRecord): Promise<Base> {
    await (this.constructor as unknown as LockableClass).incrementCounter(
      "failed_attempts",
      this.id,
    );
    return await this.reload();
  }

  async unauthenticatedMessage(this: LockableRecord): Promise<string> {
    if (Devise.paranoid) {
      return (await rbCallSuper(this, Lockable.prototype.unauthenticatedMessage)) as string;
    } else if (
      this.isAccessLocked() ||
      (this.isLockStrategyEnabled("failedAttempts") && this.isAttemptsExceeded())
    ) {
      return ":locked";
    } else if (
      this.isLockStrategyEnabled("failedAttempts") &&
      this.isLastAttempt() &&
      (this.constructor as unknown as LockableClass).lastAttemptWarning
    ) {
      return ":last_attempt";
    } else {
      return (await rbCallSuper(this, Lockable.prototype.unauthenticatedMessage)) as string;
    }
  }

  /** @internal */
  isAttemptsExceeded(this: LockableRecord): boolean {
    return this.failed_attempts! >= (this.constructor as unknown as LockableClass).maximumAttempts;
  }

  /** @internal */
  isLastAttempt(this: LockableRecord): boolean {
    return (
      this.failed_attempts === (this.constructor as unknown as LockableClass).maximumAttempts - 1
    );
  }

  /** @internal */
  isLockExpired(this: LockableRecord): boolean {
    if (this.isUnlockStrategyEnabled("time")) {
      return (
        this.locked_at != null &&
        cmp(this.locked_at, (this.constructor as unknown as LockableClass).unlockIn.ago())! < 0
      );
    } else {
      return false;
    }
  }

  /** @internal */
  async ifAccessLocked<T>(this: LockableRecord, block: () => T | Promise<T>): Promise<T | false> {
    if (this.isAccessLocked()) {
      return await block();
    } else {
      this.errors.add(Devise.unlockKeys[0], ":not_locked");
      return false;
    }
  }
}

extend(Lockable, Concern);
Object.defineProperty(Lockable, "ClassMethods", { value: ClassMethods });
delegate.call(Lockable.prototype, "isLockStrategyEnabled", "isUnlockStrategyEnabled", {
  to: "class",
});

Devise.Models!.Lockable = Lockable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Lockable {
        lockAccessBang(opts?: {
          sendInstructions?: boolean;
        }): Promise<string | boolean | undefined>;
        unlockAccessBang(): Promise<boolean | undefined>;
        resetFailedAttemptsBang(): Promise<boolean | null | undefined>;
        isAccessLocked(): boolean;
        sendUnlockInstructions(): Promise<string>;
        resendUnlockInstructions(): Promise<string | false>;
        isActiveForAuthentication(): boolean | null | Promise<boolean | null>;
        inactiveMessage(): string | Promise<string>;
        /** @returnsUnknown PERMANENT */
        isValidForAuthentication(block?: () => unknown): unknown;
        incrementFailedAttempts(): Promise<Base>;
        unauthenticatedMessage(): string | Promise<string>;
        isAttemptsExceeded(): boolean;
        isLastAttempt(): boolean;
        isLockExpired(): boolean;
        ifAccessLocked<T>(block: () => T | Promise<T>): Promise<T | false>;
        isLockStrategyEnabled(strategy: string): boolean;
        isUnlockStrategyEnabled(strategy: string): boolean;
      }

      namespace Lockable {
        interface ClassMethods extends Pick<
          LockableClass,
          | "maximumAttempts"
          | "lockStrategy"
          | "unlockStrategy"
          | "unlockIn"
          | "unlockKeys"
          | "lastAttemptWarning"
          | "isUnlockStrategyEnabled"
          | "isLockStrategyEnabled"
        > {
          sendUnlockInstructions<T>(this: ModelClass<T>, attributes?: unknown): Promise<T>;
          unlockAccessByToken<T>(this: ModelClass<T>, unlockToken: string | null): Promise<T>;
        }
      }
    }
  }
}

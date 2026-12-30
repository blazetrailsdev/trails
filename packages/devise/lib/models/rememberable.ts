import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, presence, type Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { ModelClass } from "../models.js";
import { Devise } from "../namespaces.js";
import "../modules.js";
import "../strategies/rememberable.js";
import "../hooks/rememberable.js";
import "../hooks/forgetable.js";

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

type RememberableRecord = Base &
  Omit<Rememberable, Overridden> & {
    remember_token?: string | null;
    remember_created_at: Time | null;
    authenticatableSalt?(): string | null;
  };

interface RememberableClass {
  rememberFor: Duration;
  extendRememberPeriod: boolean;
  rememberableOptions: Record<string, unknown>;
  expireAllRememberMeOnSignOut: boolean;
  rememberToken(): Promise<string>;
  toAdapter(): {
    get(id: unknown): Promise<RememberableRecord | null>;
    findFirst(options: Record<string, unknown>): Promise<unknown>;
  };
}

export const ClassMethods = {
  serializeIntoCookie(record: RememberableRecord): unknown[] {
    return [
      record.toKey(),
      record.rememberableValue(),
      rbObjAsString(new Number(Time.now().utc().toF())),
    ];
  },

  async serializeFromCookie(
    this: RememberableClass,
    ...args: unknown[]
  ): Promise<RememberableRecord | null> {
    const [id, token, generatedAt] = args;

    const record = await this.toAdapter().get(id);
    return record != null && record.isRememberMe(token as string, generatedAt) ? record : null;
  },

  async rememberToken(this: RememberableClass): Promise<string> {
    for (;;) {
      const token = Devise.friendlyToken();
      const found = await this.toAdapter().findFirst({ remember_token: token });
      if (found == null || found === false) return token;
    }
  },
};
Devise.Models!.config(
  ClassMethods,
  "rememberFor",
  "extendRememberPeriod",
  "rememberableOptions",
  "expireAllRememberMeOnSignOut",
);

export class Rememberable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  /** @internal */
  declare _rememberMe?: unknown;

  /** @returnsUnknown PERMANENT */
  get rememberMe(): unknown {
    return this._rememberMe ?? null;
  }

  set rememberMe(value: unknown) {
    this._rememberMe = value;
  }

  static requiredFields(_klass: unknown): string[] {
    return ["remember_created_at"];
  }

  async rememberMeBang(this: RememberableRecord): Promise<boolean | null | undefined> {
    if (rbObjRespondTo(this, "remember_token")) {
      this.remember_token ??= await (
        this.constructor as unknown as RememberableClass
      ).rememberToken();
    }
    this.remember_created_at ??= Time.now().utc();
    return this.isChanged ? await this.save({ validate: false }) : null;
  }

  async forgetMeBang(this: RememberableRecord): Promise<boolean | null | undefined> {
    if (!this.isPersisted()) return null;
    if (rbObjRespondTo(this, "remember_token")) this.remember_token = null;
    if ((this.constructor as unknown as RememberableClass).expireAllRememberMeOnSignOut)
      this.remember_created_at = null;
    return await this.save({ validate: false });
  }

  rememberExpiresAt(this: RememberableRecord): ReturnType<Duration["fromNow"]> {
    return (this.constructor as unknown as RememberableClass).rememberFor.fromNow();
  }

  extendRememberPeriod(this: RememberableRecord): boolean {
    return (this.constructor as unknown as RememberableClass).extendRememberPeriod;
  }

  rememberableValue(this: RememberableRecord): string {
    let salt;
    if (rbObjRespondTo(this, "remember_token")) {
      return this.remember_token as string;
    } else if (
      rbObjRespondTo(this, "authenticatableSalt") &&
      (salt = presence(this.authenticatableSalt!())) != null
    ) {
      return salt;
    } else {
      throw new RuntimeError(
        `authenticatable_salt returned nil for the ${rbModName(this.constructor)} model. ` +
          "In order to use rememberable, you must ensure a password is always set " +
          "or have a remember_token column in your model or implement your own " +
          "rememberable_value in the model with custom logic.",
      );
    }
  }

  rememberableOptions(this: RememberableRecord): Record<string, unknown> {
    return (this.constructor as unknown as RememberableClass).rememberableOptions;
  }

  afterRemembered(): void {}

  isRememberMe(this: RememberableRecord, token: string, generatedAt: unknown): boolean {
    if (typeof generatedAt === "string") {
      generatedAt = this.timeFromJson(generatedAt);
    }

    return (
      generatedAt instanceof Time &&
      cmp((this.constructor as unknown as RememberableClass).rememberFor.ago(), generatedAt)! < 0 &&
      cmp(generatedAt, (this.remember_created_at ?? Time.now()).utc())! > 0 &&
      Devise.secureCompare(this.rememberableValue(), token)
    );
  }

  /** @internal */
  timeFromJson(value: string): Time | null {
    if (/^\d+\.\d+\n?$(?![\s\S])/.test(value)) {
      return Time.at(parseFloat(value));
    } else {
      try {
        return Time.parse(value);
      } catch {
        return null;
      }
    }
  }
}

extend(Rememberable, Concern);
Object.defineProperty(Rememberable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Rememberable = Rememberable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Rememberable {
        /** @returnsUnknown PERMANENT */
        get rememberMe(): unknown;
        set rememberMe(value: unknown);
        rememberMeBang(): Promise<boolean | null | undefined>;
        forgetMeBang(): Promise<boolean | null | undefined>;
        rememberExpiresAt(): ReturnType<Duration["fromNow"]>;
        extendRememberPeriod(): boolean;
        rememberableValue(): string;
        rememberableOptions(): Record<string, unknown>;
        afterRemembered(): void | Promise<void>;
        isRememberMe(token: string, generatedAt: unknown): boolean;
        timeFromJson(value: string): Time | null;
      }

      namespace Rememberable {
        interface ClassMethods extends Pick<
          RememberableClass,
          | "rememberFor"
          | "extendRememberPeriod"
          | "rememberableOptions"
          | "expireAllRememberMeOnSignOut"
          | "rememberToken"
        > {
          serializeIntoCookie(record: Base): unknown[];
          serializeFromCookie<T>(this: ModelClass<T>, ...args: unknown[]): Promise<T | null>;
        }
      }
    }
  }
}

import type { Base } from "@blazetrails/activerecord";
import {
  Concern,
  HashWithIndifferentAccess,
  classAttribute,
  extend,
  isBlank,
  kernelArray,
} from "@blazetrails/activesupport";
import { merge } from "@blazetrails/ruby-compat/hash";
import { classModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbInspect, rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { Devise } from "../namespaces.js";
import type { ParameterFilter } from "../parameter-filter.js";

type Options = Record<string, unknown>;
type Conditions = Options | HashWithIndifferentAccess<unknown>;

interface Adapter {
  get(id: unknown): Promise<AuthenticatableRecord | null>;
  findFirst(options: unknown): Promise<AuthenticatableRecord | null>;
}

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

type AuthenticatableRecord = Base &
  Omit<Authenticatable, Overridden> & {
    authenticatableSalt(): string | null;
    get(attr: string): unknown;
    set(attr: string, value: unknown): void;
  };

interface AuthenticatableClass {
  new (attributes?: unknown): AuthenticatableRecord;
  deviseModules: string[];
  authenticationKeys: string[] | Record<string, boolean>;
  requestKeys: string[] | Record<string, boolean>;
  stripWhitespaceKeys: string[];
  caseInsensitiveKeys: string[];
  httpAuthenticatable: boolean | string[];
  paramsAuthenticatable: boolean | string[];
  skipSessionStorage: string[];
  httpAuthenticationKey: string | null;
  beforeValidation(callback: string): void;
  toAdapter(): Adapter;
  findFirstByAuthConditions(
    taintedConditions: Conditions,
    opts?: Options,
  ): Promise<AuthenticatableRecord | null>;
  findOrInitializeWithErrors(
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ): Promise<AuthenticatableRecord>;
  deviseParameterFilter(): ParameterFilter;
  /** @internal */
  _deviseParameterFilter?: ParameterFilter | null;
}

export const UNSAFE_ATTRIBUTES_FOR_SERIALIZATION = [
  "encrypted_password",
  "reset_password_token",
  "reset_password_sent_at",
  "remember_created_at",
  "sign_in_count",
  "current_sign_in_at",
  "last_sign_in_at",
  "current_sign_in_ip",
  "last_sign_in_ip",
  "password_salt",
  "confirmation_token",
  "confirmed_at",
  "confirmation_sent_at",
  "remember_token",
  "unconfirmed_email",
  "failed_attempts",
  "unlock_token",
  "locked_at",
];

export const ClassMethods = {
  serializeIntoSession(record: AuthenticatableRecord): unknown[] {
    return [record.toKey(), record.authenticatableSalt()];
  },

  async serializeFromSession(
    this: AuthenticatableClass,
    key: unknown,
    salt: unknown,
  ): Promise<AuthenticatableRecord | null> {
    const record = await this.toAdapter().get(key);
    return record != null && record.authenticatableSalt() === salt ? record : null;
  },

  isParamsAuthenticatable(this: AuthenticatableClass, strategy: string): boolean {
    return Array.isArray(this.paramsAuthenticatable)
      ? this.paramsAuthenticatable.includes(strategy)
      : this.paramsAuthenticatable;
  },

  isHttpAuthenticatable(this: AuthenticatableClass, strategy: string): boolean {
    return Array.isArray(this.httpAuthenticatable)
      ? this.httpAuthenticatable.includes(strategy)
      : this.httpAuthenticatable;
  },

  findForAuthentication(
    this: AuthenticatableClass,
    taintedConditions: Conditions,
  ): Promise<AuthenticatableRecord | null> {
    return this.findFirstByAuthConditions(taintedConditions);
  },

  findFirstByAuthConditions(
    this: AuthenticatableClass,
    taintedConditions: Conditions,
    opts: Options = {},
  ): Promise<AuthenticatableRecord | null> {
    return this.toAdapter().findFirst(
      merge(this.deviseParameterFilter().filter(taintedConditions), opts),
    );
  },

  findOrInitializeWithErrorBy(
    this: AuthenticatableClass,
    attribute: string,
    value: unknown,
    error = ":invalid",
  ): Promise<AuthenticatableRecord> {
    return this.findOrInitializeWithErrors([attribute], { [attribute]: value }, error);
  },

  async findOrInitializeWithErrors(
    this: AuthenticatableClass,
    requiredAttributes: string[],
    attributes: unknown,
    error = ":invalid",
  ): Promise<AuthenticatableRecord> {
    if (rbObjRespondTo(attributes, "permitBang")) {
      (attributes as { permitBang(): unknown }).permitBang();
    }
    const filtered = new HashWithIndifferentAccess<unknown>(
      rbObjRespondTo(attributes, "toH") ? (attributes as { toH(): Options }).toH() : attributes,
    )
      .slice(...requiredAttributes)
      .deleteIf((_key, value) => isBlank(value));

    if (filtered.size === requiredAttributes.length) {
      const record = await this.findFirstByAuthConditions(filtered);
      if (record != null) return record;
    }

    const record = new this(this.deviseParameterFilter().filter(filtered));
    for (const key of requiredAttributes) {
      record.errors.add(key, isBlank(filtered.get(key)) ? ":blank" : error);
    }
    return record;
  },

  /** @internal */
  deviseParameterFilter(this: AuthenticatableClass): ParameterFilter {
    if (!Object.hasOwn(this, "_deviseParameterFilter") || this._deviseParameterFilter == null) {
      this._deviseParameterFilter = new Devise.ParameterFilter!(
        this.caseInsensitiveKeys,
        this.stripWhitespaceKeys,
      );
    }
    return this._deviseParameterFilter;
  },
};
Devise.Models!.config(
  ClassMethods,
  "authenticationKeys",
  "requestKeys",
  "stripWhitespaceKeys",
  "caseInsensitiveKeys",
  "httpAuthenticatable",
  "paramsAuthenticatable",
  "skipSessionStorage",
  "httpAuthenticationKey",
);

export class Authenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static UNSAFE_ATTRIBUTES_FOR_SERIALIZATION = UNSAFE_ATTRIBUTES_FOR_SERIALIZATION;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }

  isValidForAuthentication(block?: () => unknown): unknown {
    return block !== undefined ? block() : true;
  }

  unauthenticatedMessage(): string {
    return ":invalid";
  }

  isActiveForAuthentication(): unknown {
    return true;
  }

  inactiveMessage(): string {
    return ":inactive";
  }

  authenticatableSalt(): string | null {
    return null;
  }

  serializableHash(this: AuthenticatableRecord, options: Options | null = null): Options {
    options = options != null ? { ...options } : {};
    options.except = [...kernelArray(options.except)];

    if (options.forceExcept != null && options.forceExcept !== false) {
      (options.except as unknown[]).push(...kernelArray(options.forceExcept));
    } else {
      (options.except as unknown[]).push(...UNSAFE_ATTRIBUTES_FOR_SERIALIZATION);
    }

    return rbCallSuper(this, Authenticatable.prototype.serializableHash, options) as Options;
  }

  inspect(this: AuthenticatableRecord): string {
    const inspection = Object.entries(this.serializableHash()).map(
      ([k, v]) =>
        `${k}: ${rbObjRespondTo(this, "attributeForInspect") ? String(this.attributeForInspect(k)) : rbInspect(v)}`,
    );
    return `#<${rbModName(this.constructor)} ${inspection.join(", ")}>`;
  }

  /** @internal */
  deviseMailer(): unknown {
    return Devise.mailer;
  }

  /** @internal */
  async sendDeviseNotification(notification: string, ...args: unknown[]): Promise<void> {
    const message = rbFSend(this.deviseMailer(), notification, this, ...args) as {
      deliverNow(): Promise<unknown>;
    };
    await message.deliverNow();
  }

  /** @internal */
  downcaseKeys(this: AuthenticatableRecord): void {
    for (const k of (this.constructor as unknown as AuthenticatableClass).caseInsensitiveKeys) {
      this.applyToAttributeOrVariable(k, "downcase");
    }
  }

  /** @internal */
  stripWhitespace(this: AuthenticatableRecord): void {
    for (const k of (this.constructor as unknown as AuthenticatableClass).stripWhitespaceKeys) {
      this.applyToAttributeOrVariable(k, "strip");
    }
  }

  /** @internal */
  applyToAttributeOrVariable(
    this: AuthenticatableRecord,
    attr: string,
    method: "downcase" | "strip",
  ): void {
    const record = this as unknown as Record<string, unknown>;
    const value = this.hasAttribute(attr) ? this.get(attr) : null;
    if (value != null && value !== false) {
      this.set(attr, tryMethod(value, method));
    } else if (rbObjRespondTo(this, attr) && rbObjRespondTo(this, `${attr}=`)) {
      const newValue = tryMethod(record[attr], method);
      record[attr] = newValue;
    }
  }
}

function tryMethod(value: unknown, method: "downcase" | "strip"): unknown {
  if (typeof value !== "string") return null;
  return method === "downcase" ? value.toLowerCase() : strip(value);
}

extend(Authenticatable, Concern);
Object.defineProperty(Authenticatable, "ClassMethods", { value: ClassMethods });
Concern.included.call(Authenticatable, null, function (this: AuthenticatableClass) {
  classAttribute.call(this, "deviseModules", { instanceWriter: false });
  this.deviseModules ||= [];

  this.beforeValidation(":downcaseKeys");
  this.beforeValidation(":stripWhitespace");
});

Devise.Models!.Authenticatable = Authenticatable;

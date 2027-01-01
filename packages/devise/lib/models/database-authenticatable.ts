import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, isBlank, isPresent } from "@blazetrails/activesupport";
import { hashAref, hashDelete } from "@blazetrails/ruby-compat/hash";
import { classModule, methodOwner } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import type { ModelClass } from "../models.js";
import { Devise } from "../namespaces.js";
import "../modules.js";
import "../strategies/database-authenticatable.js";

type Params = Record<string, unknown> | Map<string, unknown>;

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification"
  | "isValidPassword";

type DatabaseAuthenticatableRecord = Base &
  Omit<DatabaseAuthenticatable, Overridden> & {
    constructor: DatabaseAuthenticatableClass;
    encrypted_password: string | null;
    isValidPassword(password: string | null): boolean | null | Promise<boolean | null>;
    deviseEmailBeforeLastSave: unknown;
    isDeviseSavedChangeToEmail(): boolean;
    isDeviseSavedChangeToEncryptedPassword(): boolean;
    sendDeviseNotification(notification: string, ...args: unknown[]): Promise<unknown>;
  };

interface DatabaseAuthenticatableClass {
  pepper: string | null;
  stretches: number;
  sendEmailChangedNotification: boolean;
  sendPasswordChangeNotification: boolean;
  authenticationKeys: string[];
  afterUpdate(callback: string, options: { if: string }): void;
  findForAuthentication(conditions: unknown): Promise<unknown>;
}

export const ClassMethods = {
  findForDatabaseAuthentication(
    this: DatabaseAuthenticatableClass,
    conditions: unknown,
  ): Promise<unknown> {
    return this.findForAuthentication(conditions);
  },
};
Devise.Models!.config(
  ClassMethods,
  "pepper",
  "stretches",
  "sendEmailChangedNotification",
  "sendPasswordChangeNotification",
);

export class DatabaseAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  declare readonly currentPassword: string | null;
  declare passwordConfirmation: string | null;

  /** @internal */
  declare _password?: string | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _currentPassword?: string | null;
  /** @internal */
  declare _passwordConfirmation?: string | null;
  /** @internal */
  declare _skipEmailChangedNotification?: boolean;
  /** @internal */
  declare _skipPasswordChangeNotification?: boolean;

  skipEmailChangedNotificationBang(): void {
    this._skipEmailChangedNotification = true;
  }

  skipPasswordChangeNotificationBang(): void {
    this._skipPasswordChangeNotification = true;
  }

  static requiredFields(klass: DatabaseAuthenticatableClass): string[] {
    return ["encrypted_password", ...klass.authenticationKeys];
  }

  set password(newPassword: string | null) {
    this._password = newPassword;
    if (isPresent(this._password)) {
      (this as unknown as DatabaseAuthenticatableRecord).encrypted_password = (
        this as unknown as DatabaseAuthenticatableRecord
      ).passwordDigest(this._password!);
    }
  }

  /** @missingRailsName class — PERMANENT */
  isValidPassword(this: DatabaseAuthenticatableRecord, password: string | null): boolean {
    return Devise.Encryptor!.compare(this.constructor, this.encrypted_password, password);
  }

  cleanUpPasswords(): void {
    this.password = this.passwordConfirmation = null;
  }

  async updateWithPassword(
    this: DatabaseAuthenticatableRecord,
    params: Params,
  ): Promise<boolean | undefined> {
    const currentPassword = hashDelete(params, "currentPassword") as string | null;

    if (isBlank(hashAref(params, "password"))) {
      hashDelete(params, "password");
      if (isBlank(hashAref(params, "passwordConfirmation"))) {
        hashDelete(params, "passwordConfirmation");
      }
    }

    let result;
    if (await this.isValidPassword(currentPassword)) {
      result = await this.update(params as Record<string, unknown>);
    } else {
      this.assignAttributes(params);
      await this.isValid();
      this.errors.add("currentPassword", isBlank(currentPassword) ? ":blank" : ":invalid");
      result = false;
    }

    this.cleanUpPasswords();
    return result;
  }

  async updateWithoutPassword(
    this: DatabaseAuthenticatableRecord,
    params: Params,
  ): Promise<boolean | undefined> {
    hashDelete(params, "password");
    hashDelete(params, "passwordConfirmation");

    const result = await this.update(params as Record<string, unknown>);
    this.cleanUpPasswords();
    return result;
  }

  async destroyWithPassword(
    this: DatabaseAuthenticatableRecord,
    currentPassword: string | null,
  ): Promise<Base | false> {
    let result: Base | false;
    if (await this.isValidPassword(currentPassword)) {
      result = await this.destroy();
    } else {
      await this.isValid();
      this.errors.add("currentPassword", isBlank(currentPassword) ? ":blank" : ":invalid");
      result = false;
    }

    return result;
  }

  afterDatabaseAuthentication(): void {}

  authenticatableSalt(this: DatabaseAuthenticatableRecord): string | null {
    return this.encrypted_password != null ? this.encrypted_password.slice(0, 29) : null;
  }

  /** @returnsUnknown PERMANENT */
  sendEmailChangedNotification(this: DatabaseAuthenticatableRecord): Promise<unknown> {
    return this.sendDeviseNotification("emailChanged", { to: this.deviseEmailBeforeLastSave });
  }

  /** @returnsUnknown PERMANENT */
  sendPasswordChangeNotification(this: DatabaseAuthenticatableRecord): Promise<unknown> {
    return this.sendDeviseNotification("passwordChange");
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  passwordDigest(this: DatabaseAuthenticatableRecord, password: string): string {
    return Devise.Encryptor!.digest(this.constructor, password);
  }

  /** @internal */
  isSendEmailChangedNotification(this: DatabaseAuthenticatableRecord): boolean {
    return (
      (this.constructor as unknown as DatabaseAuthenticatableClass).sendEmailChangedNotification &&
      this.isDeviseSavedChangeToEmail() &&
      !this._skipEmailChangedNotification
    );
  }

  /** @internal */
  isSendPasswordChangeNotification(this: DatabaseAuthenticatableRecord): boolean {
    return (
      (this.constructor as unknown as DatabaseAuthenticatableClass)
        .sendPasswordChangeNotification &&
      this.isDeviseSavedChangeToEncryptedPassword() &&
      !this._skipPasswordChangeNotification
    );
  }
}

extend(DatabaseAuthenticatable, Concern);
Object.defineProperty(DatabaseAuthenticatable, "ClassMethods", { value: ClassMethods });
Concern.included.call(DatabaseAuthenticatable, null, function (this: DatabaseAuthenticatableClass) {
  const body = (this as unknown as typeof Base).prototype;
  const readers = ["password", "currentPassword", "passwordConfirmation"].filter(
    (mid) => methodOwner(body, mid) !== this,
  );
  const writers = ["passwordConfirmation"].filter((mid) => methodOwner(body, `${mid}=`) !== this);
  rbModAttrReader(this, ...readers);
  rbModAttrWriter(this, ...writers);
  this.afterUpdate(":sendEmailChangedNotification", { if: ":isSendEmailChangedNotification" });
  this.afterUpdate(":sendPasswordChangeNotification", {
    if: ":isSendPasswordChangeNotification",
  });
});

Devise.Models!.DatabaseAuthenticatable = DatabaseAuthenticatable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface DatabaseAuthenticatable {
        get currentPassword(): string | null;
        get password(): string | null;
        set password(newPassword: string | null);
        get passwordConfirmation(): string | null;
        set passwordConfirmation(value: string | null);
        skipEmailChangedNotificationBang(): void;
        skipPasswordChangeNotificationBang(): void;
        isValidPassword(password: string | null): boolean | null | Promise<boolean | null>;
        cleanUpPasswords(): void;
        updateWithPassword(params: Params): Promise<boolean | undefined>;
        updateWithoutPassword(params: Params): Promise<boolean | undefined>;
        destroyWithPassword(currentPassword: string | null): Promise<Base | false>;
        afterDatabaseAuthentication(): void | Promise<void>;
        authenticatableSalt(): string | null;
        /** @returnsUnknown PERMANENT */
        sendEmailChangedNotification(): Promise<unknown>;
        /** @returnsUnknown PERMANENT */
        sendPasswordChangeNotification(): Promise<unknown>;
        passwordDigest(password: string): string;
        isSendEmailChangedNotification(): boolean | undefined;
        isSendPasswordChangeNotification(): boolean;
      }

      namespace DatabaseAuthenticatable {
        interface ClassMethods extends Pick<
          DatabaseAuthenticatableClass,
          "pepper" | "stretches" | "sendEmailChangedNotification" | "sendPasswordChangeNotification"
        > {
          findForDatabaseAuthentication<T>(
            this: ModelClass<T>,
            conditions: Params,
          ): Promise<T | null>;
        }
      }
    }
  }
}

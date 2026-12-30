import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, isPresent, type Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import type { ModelClass } from "../models.js";
import { Devise } from "../namespaces.js";
import "../modules.js";

type Attributes = Record<string, unknown>;

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

type RecoverableRecord = Base &
  Omit<Recoverable, Overridden> & {
    password: string | null;
    passwordConfirmation: string | null;
    reset_password_token: string | null;
    reset_password_sent_at: Time | null;
    isDeviseRespondToAndWillSaveChangeToAttribute(attribute: string): boolean;
    sendDeviseNotification(notification: string, ...args: unknown[]): Promise<unknown>;
  };

interface RecoverableClass {
  resetPasswordKeys: string[];
  resetPasswordWithin: Duration;
  signInAfterResetPassword: boolean;
  authenticationKeys: string[] | Record<string, boolean>;
  beforeUpdate(callback: string, options: { if: string }): void;
  toAdapter(): { findFirst(options: Attributes): Promise<RecoverableRecord | null> };
  findOrInitializeWithErrors(
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ): Promise<RecoverableRecord>;
  findOrInitializeWithErrorBy(
    attribute: string,
    value: unknown,
    error?: string,
  ): Promise<RecoverableRecord>;
}

interface TokenGenerator {
  digest(klass: unknown, column: string, value: unknown): string | false;
  generate(klass: unknown, column: string): Promise<[string, string]>;
}

export const ClassMethods = {
  withResetPasswordToken(
    this: RecoverableClass,
    token: string | null,
  ): Promise<RecoverableRecord | null> {
    const resetPasswordToken = (Devise.tokenGenerator as TokenGenerator).digest(
      this,
      "reset_password_token",
      token,
    );
    return this.toAdapter().findFirst({ reset_password_token: resetPasswordToken });
  },

  async sendResetPasswordInstructions(
    this: RecoverableClass,
    attributes: unknown = {},
  ): Promise<RecoverableRecord> {
    const recoverable = await this.findOrInitializeWithErrors(
      this.resetPasswordKeys,
      attributes,
      ":not_found",
    );
    if (recoverable.isPersisted()) await recoverable.sendResetPasswordInstructions();
    return recoverable;
  },

  async resetPasswordByToken(
    this: RecoverableClass,
    attributes: Attributes | Map<string, unknown> = {},
  ): Promise<RecoverableRecord> {
    const originalToken = hashAref(attributes, "reset_password_token");
    const resetPasswordToken = (Devise.tokenGenerator as TokenGenerator).digest(
      this,
      "reset_password_token",
      originalToken,
    );

    const recoverable = await this.findOrInitializeWithErrorBy(
      "reset_password_token",
      resetPasswordToken,
    );

    if (recoverable.isPersisted()) {
      if (recoverable.isResetPasswordPeriodValid()) {
        await recoverable.resetPassword(
          hashAref(attributes, "password") as string | null,
          hashAref(attributes, "passwordConfirmation") as string | null,
        );
      } else {
        recoverable.errors.add("reset_password_token", ":expired");
      }
    }

    if (isPresent(recoverable.reset_password_token)) {
      recoverable.reset_password_token = originalToken as string | null;
    }
    return recoverable;
  },
};
Devise.Models!.config(
  ClassMethods,
  "resetPasswordKeys",
  "resetPasswordWithin",
  "signInAfterResetPassword",
);

export class Recoverable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return ["reset_password_sent_at", "reset_password_token"];
  }

  async resetPassword(
    this: RecoverableRecord,
    newPassword: string | null,
    newPasswordConfirmation: string | null,
  ): Promise<boolean | undefined> {
    if (isPresent(newPassword)) {
      this.password = newPassword;
      this.passwordConfirmation = newPasswordConfirmation;
      return await this.save();
    } else {
      this.errors.add("password", ":blank");
      return false;
    }
  }

  async sendResetPasswordInstructions(this: RecoverableRecord): Promise<string> {
    const token = await this.setResetPasswordToken();
    await this.sendResetPasswordInstructionsNotification(token);

    return token;
  }

  isResetPasswordPeriodValid(this: RecoverableRecord): boolean | null {
    return (
      this.reset_password_sent_at &&
      cmp(
        this.reset_password_sent_at.utc(),
        ((this.constructor as unknown as RecoverableClass).resetPasswordWithin.ago() as Time).utc(),
      )! >= 0
    );
  }

  /** @internal */
  clearResetPasswordToken(this: RecoverableRecord): void {
    this.reset_password_token = null;
    this.reset_password_sent_at = null;
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  async setResetPasswordToken(this: RecoverableRecord): Promise<string> {
    const [raw, enc] = await (Devise.tokenGenerator as TokenGenerator).generate(
      this.constructor,
      "reset_password_token",
    );

    this.reset_password_token = enc;
    this.reset_password_sent_at = Time.now().utc();
    await this.save({ validate: false });
    return raw;
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  sendResetPasswordInstructionsNotification(
    this: RecoverableRecord,
    token: string,
  ): Promise<unknown> {
    return this.sendDeviseNotification("resetPasswordInstructions", token, {});
  }

  /** @internal */
  isClearResetPasswordToken(this: RecoverableRecord): boolean {
    const encryptedPasswordChanged =
      this.isDeviseRespondToAndWillSaveChangeToAttribute("encrypted_password");
    const authenticationKeysChanged = rbFArray(
      (this.constructor as unknown as RecoverableClass).authenticationKeys,
    ).some((attribute) => {
      const changed = this.isDeviseRespondToAndWillSaveChangeToAttribute(String(attribute));
      return changed != null && changed !== false;
    });

    return authenticationKeysChanged || encryptedPasswordChanged;
  }
}

extend(Recoverable, Concern);
Object.defineProperty(Recoverable, "ClassMethods", { value: ClassMethods });
Concern.included.call(Recoverable, null, function (this: RecoverableClass) {
  this.beforeUpdate(":clearResetPasswordToken", { if: ":isClearResetPasswordToken" });
});

Devise.Models!.Recoverable = Recoverable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Recoverable {
        resetPassword(
          newPassword: string | null,
          newPasswordConfirmation: string | null,
        ): Promise<boolean | undefined>;
        sendResetPasswordInstructions(): Promise<string>;
        isResetPasswordPeriodValid(): boolean | null;
        clearResetPasswordToken(): void | Promise<void>;
        setResetPasswordToken(): Promise<string>;
        /** @returnsUnknown PERMANENT */
        sendResetPasswordInstructionsNotification(token: string): Promise<unknown>;
        isClearResetPasswordToken(): boolean;
      }

      namespace Recoverable {
        interface ClassMethods extends Pick<
          RecoverableClass,
          "resetPasswordKeys" | "resetPasswordWithin" | "signInAfterResetPassword"
        > {
          withResetPasswordToken<T>(this: ModelClass<T>, token: string | null): Promise<T | null>;
          sendResetPasswordInstructions<T>(this: ModelClass<T>, attributes?: unknown): Promise<T>;
          resetPasswordByToken<T>(
            this: ModelClass<T>,
            attributes?: Attributes | Map<string, unknown>,
          ): Promise<T>;
        }
      }
    }
  }
}

import { LengthValidator } from "@blazetrails/activemodel";
import { UniquenessValidator, type Base } from "@blazetrails/activerecord";
import { classify, constantize, extend, isBlank } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule, include, included, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbModToS, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import type { Range } from "@blazetrails/ruby-compat/range";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { constGet } from "@blazetrails/ruby-compat/variable";
import "../devise-security.js";
import "../validators/password-complexity-validator.js";
import { Compatibility } from "./compatibility.js";

type ValidatorClass = Extract<
  Parameters<Base["validatesWith"]>[0],
  new (options: Record<string, unknown>) => object
>;

type SecureValidatableRecord = Base &
  SecureValidatable & {
    email: string | null;
    password: string | null;
    passwordConfirmation: string | null;
    password_salt?: string | null;
    password_saltWas?: string | null;
    encrypted_passwordWas: string | null;
    isValidPassword(password: string | null): boolean | null | Promise<boolean | null>;
    isWillSaveChangeToEncrypted_password(): unknown;
  };

type SecureValidatableClass = typeof Base & {
  authenticationKeys: string[];
  caseInsensitiveKeys: string[];
  allowPasswordsEqualToEmail: boolean;
  emailValidation: boolean | Record<string, unknown>;
  passwordComplexity: Record<string, number>;
  passwordComplexityValidator: string | ValidatorClass;
  passwordLength: Range<number>;
  isUniquenessValidationOfLogin(): boolean;
  loginAttribute(): string;
  isDeviseValidationEnabled(): boolean;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    SecureValidatable?: typeof SecureValidatable;
  }
}

export const ClassMethods = {
  /** @internal */
  isUniquenessValidationOfLogin(this: SecureValidatableClass): boolean {
    return this.validators().some((validator) => {
      return (
        validator instanceof UniquenessValidator &&
        validator.attributes.includes(this.loginAttribute())
      );
    });
  },

  /** @internal */
  loginAttribute(this: SecureValidatableClass): string {
    return this.authenticationKeys[0];
  },

  /** @internal */
  isDeviseValidationEnabled(this: SecureValidatableClass): boolean {
    return rbModAncestors(this)
      .map((mod) => rbModToS(mod))
      .includes("Devise::Models::Validatable");
  },
};
Devise.Models!.config(
  ClassMethods,
  "allowPasswordsEqualToEmail",
  "emailValidation",
  "passwordComplexity",
  "passwordComplexityValidator",
  "passwordLength",
);

export class SecureValidatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static ClassMethods = ClassMethods;

  static [included](base: SecureValidatableClass): void {
    extend(base, ClassMethods);
    SecureValidatable.assertSecureValidationsApiBang(base);

    let alreadyValidatedEmail = false;

    if (!base.isUniquenessValidationOfLogin()) {
      const validationCondition = `:${base.loginAttribute()}Changed`;

      base.validates(base.loginAttribute(), {
        uniqueness: {
          scope: base.authenticationKeys.slice(1),
          caseSensitive: rtest(base.caseInsensitiveKeys),
        },
        if: validationCondition,
      });

      alreadyValidatedEmail = base.loginAttribute() === "email";
    }

    if (!base.isDeviseValidationEnabled()) {
      base.validates("email", { presence: true, if: ":isEmailRequired" });
      if (!alreadyValidatedEmail) {
        base.validates("email", { uniqueness: true, allowBlank: true, if: ":emailChanged" });
      }

      base.validatesPresenceOf("password", { if: ":isPasswordRequired" });
      base.validatesConfirmationOf("password", { if: ":isPasswordRequired" });

      base.validate(
        async (record: SecureValidatableRecord) => {
          await record.validatesWith(LengthValidator, {
            attributes: "password",
            allowBlank: true,
            in: record.passwordLength,
          });
        },
        { if: ":isPasswordRequired" },
      );
    }

    base.validate(async (record: SecureValidatableRecord) => {
      if (rtest(record.emailValidation)) {
        await record.validatesWith(
          constGet(SecureValidatable, "EmailValidator") as ValidatorClass,
          {
            attributes: "email",
          },
        );
      }
    });

    base.validate(
      async (record: SecureValidatableRecord) => {
        await record.validatesWith(
          typeof record.passwordComplexityValidator === "function"
            ? record.passwordComplexityValidator
            : (constantize(classify(record.passwordComplexityValidator)) as ValidatorClass),
          { attributes: "password", ...record.passwordComplexity },
        );
      },
      { if: ":isPasswordRequired" },
    );

    base.validate(":currentEqualPasswordValidation");

    base.validate(":emailNotEqualPasswordValidation");
  }

  static assertSecureValidationsApiBang(base: object): void {
    if (!rbObjRespondTo(base, "validates")) {
      throw new RuntimeError(`Could not use SecureValidatable on ${rbModToS(base)}`);
    }
  }

  async currentEqualPasswordValidation(this: SecureValidatableRecord): Promise<void> {
    if (
      this.isNewRecord() ||
      !rtest(this.isWillSaveChangeToEncrypted_password()) ||
      isBlank(this.password)
    ) {
      return;
    }

    const dummy = new (
      this.constructor as unknown as new (
        attributes: Record<string, unknown>,
      ) => SecureValidatableRecord
    )({ encrypted_password: this.encrypted_passwordWas });
    if (rbObjRespondTo(this, "password_salt")) dummy.password_salt = this.password_saltWas;
    if (await dummy.isValidPassword(this.password)) {
      this.errors.add("password", ":equal_to_current_password");
    }
  }

  emailNotEqualPasswordValidation(this: SecureValidatableRecord): void {
    if (this.allowPasswordsEqualToEmail) return;

    if (
      isBlank(this.password) ||
      isBlank(this.email) ||
      (!this.isNewRecord() && !rtest(this.isWillSaveChangeToEncrypted_password()))
    ) {
      return;
    }

    if (
      !Devise.secureCompare(strip(this.password!.toLowerCase()), strip(this.email!.toLowerCase()))
    ) {
      return;
    }

    this.errors.add("password", ":equal_to_email");
  }

  /** @internal */
  isPasswordRequired(this: SecureValidatableRecord): boolean {
    return !this.isPersisted() || this.password != null || this.passwordConfirmation != null;
  }

  /** @internal */
  isEmailRequired(): boolean {
    return true;
  }

  get allowPasswordsEqualToEmail(): boolean {
    return (this.constructor as unknown as SecureValidatableClass).allowPasswordsEqualToEmail;
  }

  get emailValidation(): boolean | Record<string, unknown> {
    return (this.constructor as unknown as SecureValidatableClass).emailValidation;
  }

  get passwordComplexity(): Record<string, number> {
    return (this.constructor as unknown as SecureValidatableClass).passwordComplexity;
  }

  get passwordComplexityValidator(): string | ValidatorClass {
    return (this.constructor as unknown as SecureValidatableClass).passwordComplexityValidator;
  }

  get passwordLength(): Range<number> {
    return (this.constructor as unknown as SecureValidatableClass).passwordLength;
  }
}

include(SecureValidatable, Compatibility);

Devise.Models!.SecureValidatable = SecureValidatable;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface SecureValidatable extends Compatibility {
        currentEqualPasswordValidation(): Promise<void>;
        emailNotEqualPasswordValidation(): void;
        isPasswordRequired(): boolean | Promise<boolean>;
        isEmailRequired(): boolean | Promise<boolean>;
        get allowPasswordsEqualToEmail(): boolean;
        get emailValidation(): boolean | Record<string, unknown>;
        get passwordComplexity(): Record<string, number>;
        get passwordComplexityValidator(): string | ValidatorClass;
        get passwordLength(): Range<number>;
      }

      namespace SecureValidatable {
        type ClassMethods = Pick<
          SecureValidatableClass,
          | "allowPasswordsEqualToEmail"
          | "emailValidation"
          | "passwordComplexity"
          | "passwordComplexityValidator"
          | "passwordLength"
          | "isUniquenessValidationOfLogin"
          | "loginAttribute"
          | "isDeviseValidationEnabled"
        >;
      }
    }
  }
}

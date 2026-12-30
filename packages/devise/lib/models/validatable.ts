import { toSentence } from "@blazetrails/activesupport";
import { classModule, extend, included } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Range } from "@blazetrails/ruby-compat/range";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Devise } from "../namespaces.js";
import "../modules.js";

type Options = Record<string, unknown>;
type Validation = (attribute: string, options: Options) => void;

interface ValidatableClass {
  emailRegexp: RegExp;
  passwordLength: Range<number>;
  validatesPresenceOf: Validation;
  validatesUniquenessOf: Validation;
  validatesFormatOf: Validation;
  validatesConfirmationOf: Validation;
  validatesLengthOf: Validation;
}

interface ValidatableRecord {
  password: string | null;
  passwordConfirmation: string | null;
  isPersisted(): boolean;
}

export const VALIDATIONS = Object.freeze([
  "validatesPresenceOf",
  "validatesUniquenessOf",
  "validatesFormatOf",
  "validatesConfirmationOf",
  "validatesLengthOf",
]);

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "emailRegexp", "passwordLength");

export class Validatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static VALIDATIONS = VALIDATIONS;
  static ClassMethods = ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }

  static [included](base: ValidatableClass): void {
    extend(base, ClassMethods);
    Validatable.assertValidationsApiBang(base);

    base.validatesPresenceOf("email", { if: ":isEmailRequired" });
    base.validatesUniquenessOf("email", {
      allowBlank: true,
      caseSensitive: true,
      if: ":isDeviseWillSaveChangeToEmail",
    });
    base.validatesFormatOf("email", {
      with: base.emailRegexp,
      allowBlank: true,
      if: ":isDeviseWillSaveChangeToEmail",
    });

    base.validatesPresenceOf("password", { if: ":isPasswordRequired" });
    base.validatesConfirmationOf("password", { if: ":isPasswordRequired" });
    base.validatesLengthOf("password", {
      minimum: () => base.passwordLength.min(),
      maximum: () => base.passwordLength.max(),
      allowBlank: true,
    });
  }

  static assertValidationsApiBang(base: object): void {
    const unavailableValidations = VALIDATIONS.filter((v) => !rbObjRespondTo(base, v));

    if (unavailableValidations.length > 0) {
      throw new RuntimeError(
        `Could not use :validatable module since ${rbModName(base)} does not respond ` +
          `to the following methods: ${toSentence(unavailableValidations)}.`,
      );
    }
  }

  /** @internal */
  isPasswordRequired(this: ValidatableRecord): boolean {
    return !this.isPersisted() || this.password != null || this.passwordConfirmation != null;
  }

  /** @internal */
  isEmailRequired(): boolean {
    return true;
  }
}

Devise.Models!.Validatable = Validatable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Validatable {
        isPasswordRequired(): boolean | Promise<boolean>;
        isEmailRequired(): boolean | Promise<boolean>;
      }

      namespace Validatable {
        type ClassMethods = Pick<ValidatableClass, "emailRegexp" | "passwordLength">;
      }
    }
  }
}

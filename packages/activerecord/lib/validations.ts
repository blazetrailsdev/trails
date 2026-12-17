import type { AttrNameArg } from "@blazetrails/activemodel";
import { I18n, Model } from "@blazetrails/activemodel";
import { ActiveRecordError } from "./errors.js";
import { ActiveRecord } from "./namespaces.js";

export type ValidationContextArg = string | string[] | null;
import { AbsenceValidator } from "./validations/absence.js";
import { AssociatedValidator, validatesAssociated } from "./validations/associated.js";
import { LengthValidator } from "./validations/length.js";
import { NumericalityValidator } from "./validations/numericality.js";
import { PresenceValidator } from "./validations/presence.js";
import { UniquenessValidator, validatesUniquenessOf } from "./validations/uniqueness.js";

export {
  AbsenceValidator,
  AssociatedValidator,
  LengthValidator,
  NumericalityValidator,
  PresenceValidator,
  UniquenessValidator,
  validatesAssociated,
  validatesUniquenessOf,
};

export class RecordInvalid extends ActiveRecordError {
  readonly record: any;

  constructor(record: any) {
    let message: string;
    if (record) {
      const errors = (record.errors?.fullMessages as string[] | undefined)?.join(", ") ?? "";
      message = I18n.t(`${record.constructor.i18nScope}.errors.messages.record_invalid`, {
        errors,
        default: ":errors.messages.record_invalid",
      }) as string;
    } else {
      message = "Record invalid";
    }
    super(message);
    this.name = "ActiveRecord::RecordInvalid";
    this.record = record;
  }
}

export const Validations = {
  validate,
  customValidationContext,
  defaultValidationContext,
  raiseValidationError,
  performValidations,
} as {
  validate: typeof validate;
  customValidationContext: typeof customValidationContext;
  defaultValidationContext: typeof defaultValidationContext;
  raiseValidationError: typeof raiseValidationError;
  performValidations: typeof performValidations;
  AbsenceValidator: typeof AbsenceValidator;
  AssociatedValidator: typeof AssociatedValidator;
  LengthValidator: typeof LengthValidator;
  NumericalityValidator: typeof NumericalityValidator;
  PresenceValidator: typeof PresenceValidator;
  UniquenessValidator: typeof UniquenessValidator;
};

ActiveRecord.Validations = Validations;
Validations.AbsenceValidator = AbsenceValidator;
Validations.AssociatedValidator = AssociatedValidator;
Validations.LengthValidator = LengthValidator;
Validations.NumericalityValidator = NumericalityValidator;
Validations.PresenceValidator = PresenceValidator;
Validations.UniquenessValidator = UniquenessValidator;

export interface Validations {
  validate(context?: ValidationContextArg): Promise<boolean>;
  isValid(context?: ValidationContextArg): Promise<boolean>;
}

export interface ValidationsClassMethods {
  validatesAbsenceOf(...attrNames: AttrNameArg[]): void;
  validatesLengthOf(...attrNames: AttrNameArg[]): void;
  validatesSizeOf(...attrNames: AttrNameArg[]): void;
  validatesNumericalityOf(...attrNames: AttrNameArg[]): void;
  validatesPresenceOf(...attrNames: AttrNameArg[]): void;
  validatesAssociated(...attrNames: AttrNameArg[]): void;
  validatesUniquenessOf(...attrNames: AttrNameArg[]): void;
}

interface ValidationsHost {
  _validationContext?: ValidationContextArg;
  isNewRecord?(): boolean;
  _newRecord?: boolean;
  errors: { isEmpty(): boolean };
  isValid(context?: ValidationContextArg): Promise<boolean>;
  association?(name: string): { loaded?: boolean; target?: unknown } | undefined;
  readAttribute(name: string): unknown;
}

export async function save<T>(
  this: ValidationsHost,
  options: { validate?: boolean; context?: string } | undefined,
  superFn: () => Promise<T>,
): Promise<T | false> {
  return (await performValidations.call(this, options)) ? superFn() : false;
}

export async function saveBang<T>(
  this: ValidationsHost,
  options: { validate?: boolean; context?: string } | undefined,
  superFn: () => Promise<T>,
): Promise<T> {
  return (await performValidations.call(this, options)) ? superFn() : raiseValidationError(this);
}

export async function isValid(
  this: ValidationsHost,
  context: ValidationContextArg = null,
): Promise<boolean> {
  context ??= defaultValidationContext.call(this);
  const output = await Model.prototype.isValid.call(this, context);
  return this.errors.isEmpty() && output;
}

export function validate(this: ValidationsHost, context?: ValidationContextArg): Promise<boolean> {
  return isValid.call(this, context);
}

export function customValidationContext(this: ValidationsHost): boolean {
  const ctx = this._validationContext;
  return ctx != null && ctx !== "create" && ctx !== "update";
}

/** @internal */
export function defaultValidationContext(this: ValidationsHost): string {
  return this.isNewRecord?.() || this._newRecord ? "create" : "update";
}

/** @internal */
export async function performValidations(
  this: ValidationsHost,
  options: { validate?: boolean; context?: string } = {},
): Promise<boolean> {
  return options.validate === false || (await this.isValid(options.context));
}

/** @internal */
export function raiseValidationError(record: unknown): never {
  throw new RecordInvalid(record);
}

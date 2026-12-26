import type { Errors } from "./errors.js";
import { ValidationContext, ClassMethods as ValidationsClassMethods } from "./validations.js";
import { HelperMethods } from "./validations/helper-methods.js";
import {
  Callbacks as ASCallbacks,
  include,
  included,
  runLoadHooks,
  ToJsonWithActiveSupportEncoder,
  transformKeys,
  type Included,
  type Extended,
} from "@blazetrails/activesupport";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded, methodCacheSerial, rbObjDup } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Translation } from "./translation.js";
import { ModelName } from "./naming.js";
import { defineModelCallbacks as defineModelCallbacksImpl } from "./callbacks.js";
import { EachValidator, Validator as ValidatorBase } from "./validator.js";
import type { ValidatableRecord } from "./validator.js";
import type { ConditionalOptions, ValidateArgs } from "./validations.js";
import * as Validates from "./validations/validates.js";
import { ClassMethods as WithClassMethods } from "./validations/with.js";
import type { ClassMethods as ConversionClassMethods } from "./conversion.js";
import { Access } from "./access.js";
import { Naming } from "./naming.js";
import { API } from "./api.js";
import { Attributes } from "./attributes.js";
import type { AttributeSet } from "./attribute-set.js";

type ValidatorLike = ValidatorBase | EachValidator | { validate(record: ValidatableRecord): void };

export interface Model extends API, Access, Naming {
  runCallbacks(
    ...args: Parameters<Included<typeof ASCallbacks>["runCallbacks"]>
  ): ReturnType<Included<typeof ASCallbacks>["runCallbacks"]>;
  freeze(): this;

  /** @internal */
  initializeDup(other: unknown): void;
}

/** @perf 100ns — PERMANENT */
const _includesAttributesCache = new WeakMap<object, { serial: number; value: boolean }>();

/** @perf 100ns — PERMANENT */
function _includesAttributes(klass: {
  prototype: object;
}): klass is { prototype: object; _defaultAttributes(): AttributeSet } {
  const hit = _includesAttributesCache.get(klass);
  if (hit && hit.serial === methodCacheSerial) return hit.value;
  const serial = methodCacheSerial;
  const value = isModuleIncluded(klass, Attributes);
  _includesAttributesCache.set(klass, { serial, value });
  return value;
}

export class Model {
  /** @noRailsEquivalent CONVERGEABLE model-is-an-includable-concern */
  static [included](base: { new (...args: never[]): unknown; prototype: object }): void {
    include(base, API);
    include(base, Access);
  }

  declare static paramDelimiter: string;
  declare private static _modelName: ModelName | null;
  declare static _validators: Hash<string | null, Array<ValidatorLike>>;
  declare static _isValidators: boolean;

  declare static _toPartialPath: Extended<typeof ConversionClassMethods>["_toPartialPath"];

  declare static validates: Extended<typeof Validates>["validates"];

  declare static validatesBang: Extended<typeof Validates>["validatesBang"];

  declare static clearValidatorsBang: Extended<
    typeof ValidationsClassMethods
  >["clearValidatorsBang"];

  declare static isAttributeMethod: Extended<typeof ValidationsClassMethods>["isAttributeMethod"];

  declare static validate: <T extends ValidatableRecord = ValidatableRecord>(
    ...args: ValidateArgs<T>
  ) => void;

  declare static validatesEach: <T extends ValidatableRecord = ValidatableRecord>(
    attrNames: Array<string | string[]>,
    block: (record: T, attribute: string, value: unknown) => void,
    options?: ConditionalOptions,
  ) => void;

  declare static validatesWith: Extended<typeof WithClassMethods>["validatesWith"];

  declare static validators: Extended<typeof ValidationsClassMethods>["validators"];

  declare static validatorsOn: Extended<typeof ValidationsClassMethods>["validatorsOn"];

  declare static validatesPresenceOf: Extended<typeof HelperMethods>["validatesPresenceOf"];
  declare static validatesAbsenceOf: Extended<typeof HelperMethods>["validatesAbsenceOf"];
  declare static validatesLengthOf: Extended<typeof HelperMethods>["validatesLengthOf"];
  declare static validatesSizeOf: Extended<typeof HelperMethods>["validatesSizeOf"];
  declare static validatesNumericalityOf: Extended<typeof HelperMethods>["validatesNumericalityOf"];
  declare static validatesInclusionOf: Extended<typeof HelperMethods>["validatesInclusionOf"];
  declare static validatesExclusionOf: Extended<typeof HelperMethods>["validatesExclusionOf"];
  declare static validatesFormatOf: Extended<typeof HelperMethods>["validatesFormatOf"];
  declare static validatesAcceptanceOf: Extended<typeof HelperMethods>["validatesAcceptanceOf"];
  declare static validatesConfirmationOf: Extended<typeof HelperMethods>["validatesConfirmationOf"];
  declare static validatesComparisonOf: Extended<typeof HelperMethods>["validatesComparisonOf"];

  /** @internal */
  declare static _mergeAttributes: Extended<typeof HelperMethods>["_mergeAttributes"];

  declare static setCallback: Extended<typeof ASCallbacks.ClassMethods>["setCallback"];
  declare static skipCallback: Extended<typeof ASCallbacks.ClassMethods>["skipCallback"];
  declare static resetCallbacks: Extended<typeof ASCallbacks.ClassMethods>["resetCallbacks"];

  declare static defineModelCallbacks: typeof defineModelCallbacksImpl;

  declare static humanAttributeName: Translation["humanAttributeName"];

  declare static i18nScope: string;

  declare static lookupAncestors: () => Array<{
    new (...args: never[]): unknown;
    modelName: ModelName;
  }>;

  declare static modelName: ModelName;

  /** @internal */
  declare _errors?: Errors<this>;

  declare errors: Errors<this>;

  /** @internal */
  declare static predicateForValidationContext: Extended<
    typeof ValidationsClassMethods
  >["predicateForValidationContext"];

  /** @internal */
  declare static _validatesDefaultKeys: Extended<typeof Validates>["_validatesDefaultKeys"];

  /** @internal */
  declare static _parseValidatesOptions: Extended<typeof Validates>["_parseValidatesOptions"];

  /**
   * @inventedArm if — PERMANENT
   * @inlinedFrom ActiveModel::Attributes#initialize rails/v8.1.4.1/activemodel/lib/active_model/attributes.rb:106-109
   */
  constructor(attributes: Record<string, unknown> | Map<string, unknown> | null = {}) {
    const klass = new.target;
    const stateInitializer = TopLevel.StateMachines?.Integrations?.ActiveModel?.StateInitializer;
    if (_includesAttributes(klass)) {
      Reflect.set(this, "_attributes", klass._defaultAttributes().deepDup());
    }

    if (stateInitializer !== undefined && isModuleIncluded(klass, stateInitializer)) {
      const { attributeAliases, stateMachines } = klass as typeof Model & {
        attributeAliases?: Record<string, string>;
        stateMachines: StateMachineCollection;
      };
      const attrs = transformKeys(this.sanitizeForMassAssignment(attributes ?? {}), (key) =>
        attributeAliases !== undefined && Object.hasOwn(attributeAliases, key)
          ? attributeAliases[key]
          : key,
      );
      stateMachines.initializeStates(this, {}, attrs, () => this.assignAttributes(attrs));
      return;
    }

    if (attributes != null) this.assignAttributes(attributes);
  }

  /** @internal */
  _contextForValidation?: ValidationContext;

  dup(): this {
    return rbObjDup(this);
  }
}

include(Model, API);

include(Model, ToJsonWithActiveSupportEncoder);

include(Model, Access);

runLoadHooks("active_model", Model);

export interface StateMachineIntegrations {
  ActiveModel?: { StateInitializer: object };
}

interface StateMachineCollection {
  initializeStates(
    object: object,
    options: object,
    attributes: Record<string, unknown> | Map<string, unknown>,
    block?: (() => unknown) | null,
  ): unknown;
}

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    StateMachines?: { Integrations?: StateMachineIntegrations };
  }
}

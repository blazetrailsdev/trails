import { EachValidator } from "../validator.js";
import type { ValidatableRecord } from "../validator.js";
import { include, kernelArray } from "@blazetrails/activesupport";
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { includedModules } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import type { AttrNameArg, HelperMethodsHost } from "./helper-methods.js";

interface AttributeMethodQueryable {
  prototype: object;
  isAttributeMethod(attribute: string): boolean;
}

export class AcceptanceValidator extends EachValidator {
  /** @internal */
  declare isAcceptableOption: typeof isAcceptableOption;

  constructor(options: Record<string, unknown> & { attributes?: string | string[] }) {
    super(Object.assign({ allowNil: true, accept: ["1", true] }, options));
    this.setupBang(options.class as AttributeMethodQueryable);
  }

  validateEach(record: ValidatableRecord, attribute: string, value: unknown): void {
    if (!this.isAcceptableOption(value)) {
      const { accept, allowNil, ...options } = this.options;
      record.errors.add(attribute, ":accepted", options);
    }
  }

  /**
   * @internal
   * @inventedArm defineOn — PERMANENT
   */
  setupBang(klass: AttributeMethodQueryable): void {
    const defineAttributes = new LazilyDefineAttributes(this.attributes);
    if (!aryIncludes(includedModules(klass), defineAttributes)) {
      defineAttributes.defineOn(klass);
      include(klass, defineAttributes);
    }
  }
}

export class LazilyDefineAttributes {
  readonly #attributes: readonly string[];

  #lock: object | null = {};

  constructor(attributes: readonly string[]) {
    this.#attributes = attributes.map((name) => String(name));
  }

  matches(methodName: string): boolean {
    const attrName = methodName.replace(/=$/, "");
    return this.attributes.some((name) => name === attrName);
  }

  defineOn(klass: AttributeMethodQueryable): void {
    if (!this.#lock) return;

    const attrReaders = this.attributes.filter((name) => !klass.isAttributeMethod(name));
    const attrWriters = this.attributes.filter((name) => !klass.isAttributeMethod(`${name}=`));

    rbModAttrReader({ prototype: this }, ...attrReaders);
    rbModAttrWriter({ prototype: this }, ...attrWriters);

    this.#lock = null;
  }

  equals(other: unknown): boolean {
    return (
      other instanceof LazilyDefineAttributes &&
      this.constructor === other.constructor &&
      this.attributes.length === other.attributes.length &&
      this.attributes.every((name, i) => name === other.attributes[i])
    );
  }

  protected get attributes(): readonly string[] {
    return this.#attributes;
  }
}

/** @internal */
export function isAcceptableOption(
  this: { options: Record<string, unknown> },
  value: unknown,
): boolean {
  return aryIncludes(kernelArray(this.options.accept), value);
}

AcceptanceValidator.prototype.isAcceptableOption = isAcceptableOption;

export const HelperMethods = {
  validatesAcceptanceOf(this: HelperMethodsHost, ...attrNames: AttrNameArg[]): void {
    return this.validatesWith(AcceptanceValidator, this._mergeAttributes(attrNames));
  },
};

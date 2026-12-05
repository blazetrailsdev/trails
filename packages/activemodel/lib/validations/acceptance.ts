import { EachValidator } from "../validator.js";
import type { ValidatableRecord } from "../validator.js";
import { include, included, kernelArray } from "@blazetrails/activesupport";
import { markModuleObject } from "@blazetrails/ruby-compat/classpath";
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { includedModules, reopenable } from "@blazetrails/ruby-compat/include";
import {
  rbModAttrReader,
  rbModDefineMethod,
  rbModAttrWriter,
  rbModRemoveMethod,
} from "@blazetrails/ruby-compat/object";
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

  /** @internal */
  setupBang(klass: AttributeMethodQueryable): void {
    const defineAttributes = new LazilyDefineAttributes(this.attributes);
    if (!aryIncludes(includedModules(klass), defineAttributes)) {
      include(klass, defineAttributes);
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export class LazilyDefineAttributes {
  declare protected readonly attributes: readonly string[];

  #lock: object | null = null;

  constructor(attributes: readonly string[]) {
    Object.defineProperty(this, "attributes", { value: attributes.map((name) => String(name)) });
    Object.defineProperty(this, reopenable, { value: true });
    markModuleObject(this);
  }

  matches(methodName: string): boolean {
    const attrName = methodName.replace(/=$/, "");
    return this.attributes.some((name) => name === attrName);
  }

  defineOn(klass: AttributeMethodQueryable): void {
    if (!this.#lock) return;

    const attrReaders = this.attributes.filter((name) => !klass.isAttributeMethod(name));
    const attrWriters = this.attributes.filter((name) => !klass.isAttributeMethod(`${name}=`));

    rbModRemoveMethod(this, ...this.attributes);

    rbModAttrReader(this, ...attrReaders);
    rbModAttrWriter(this, ...attrWriters);

    this.#lock = null;
  }

  /** @noRailsEquivalent PERMANENT */
  [included](klass: AttributeMethodQueryable): void {
    this.#lock = {};
    const defineOn = () => this.defineOn(klass);

    for (const name of this.attributes) {
      rbModDefineMethod(this, name, {
        get(this: Record<string, unknown>) {
          defineOn();
          return this[name];
        },
        set(this: Record<string, unknown>, value: unknown) {
          defineOn();
          this[name] = value;
        },
      });
    }
  }

  equals(other: unknown): boolean {
    return (
      other instanceof LazilyDefineAttributes &&
      this.constructor === other.constructor &&
      this.attributes.length === other.attributes.length &&
      this.attributes.every((name, i) => name === other.attributes[i])
    );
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

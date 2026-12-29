import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import {
  classAttribute,
  humanize,
  deepDup,
  isPlainObject,
  runLoadHooks,
  underscore,
} from "@blazetrails/activesupport";
import { except } from "@blazetrails/ruby-compat/hash";
import { rbDefineAllocFunc, rbObjDup } from "@blazetrails/ruby-compat/include";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { rbMarshalDefineCompat } from "@blazetrails/ruby-compat/marshal";
import {
  RObject,
  rbInspect,
  rbModName,
  rbObjInstanceVariables,
  rbObjAsString,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  toS,
  toSym,
} from "@blazetrails/ruby-compat/object";
import type { Psych } from "@blazetrails/ruby-compat/psych";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { MissingTranslation, type TranslateKey } from "@blazetrails/i18n";
import { I18n } from "./i18n.js";
import { ActiveModel } from "./namespaces.js";

type ModelBase = object | null;

interface ValidatableBase {
  readAttributeForValidation(attribute: string): unknown;
  modelName: { human(): string };
  constructor: ModelClass;
}

interface ModelClass {
  i18nScope?: string;
  modelName: { i18nKey: string };
  humanAttributeName(attr: string, options?: { default?: string; base?: ModelBase }): string;
  lookupAncestors(): ModelClass[];
}

const CALLBACKS_OPTIONS: string[] = [
  "if",
  "unless",
  "on",
  "allow_nil",
  "allow_blank",
  "strict",
  "allowNil",
  "allowBlank",
];
const MESSAGE_OPTIONS: string[] = ["message"];

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function dataSymbols(iv: string, value: unknown): unknown {
  if (isSymbol(value)) return Symbol.for(symbolToS(value));
  if (iv === "@options" && isPlainObject(value) && isSymbol(value.message)) {
    return { ...value, message: Symbol.for(symbolToS(value.message)) };
  }
  return value;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function codeSymbols(iv: string, value: unknown): unknown {
  if (typeof value === "symbol") return toSym(value);
  if (iv === "@options" && value instanceof Map) {
    const options: Record<string, unknown> = {};
    for (const [key, option] of value) {
      options[rbObjAsString(key)] = typeof option === "symbol" ? toSym(option) : option;
    }
    return options;
  }
  return value;
}

function optionsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!optionsEqual(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }
  if (a instanceof RegExp || b instanceof RegExp) return false;
  if (isPlainObject(a) && isPlainObject(b)) {
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (const k of ak) {
      if (!Object.hasOwn(b, k)) return false;
      if (!optionsEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
        return false;
    }
    return true;
  }
  if (typeof (a as { equals?: unknown }).equals === "function") {
    return (a as { equals(other: unknown): boolean }).equals(b);
  }
  return false;
}

export class Error {
  declare static i18nCustomizeFullMessage: boolean;

  static {
    classAttribute.call(this, "i18nCustomizeFullMessage", { default: false });
  }

  base: ModelBase;
  attribute: string;
  type: string;
  rawType: string | null;
  options: Record<string, unknown>;

  static fullMessage(attribute: string, message: string | null, base: ModelBase): string | null;
  static fullMessage(
    attribute: string,
    message: string | null,
    base: ValidatableBase,
  ): string | null {
    if (attribute === ":base") return message;

    const baseClass = base.constructor;
    attribute = isSymbol(attribute) ? symbolToS(attribute) : toS(attribute);

    let defaults: unknown[];
    if (this.i18nCustomizeFullMessage && rbObjRespondTo(baseClass, "i18nScope")) {
      attribute = attribute.replace(/\[\d+\]/g, "");
      const parts = attribute.split(".");
      const attributeName = parts.pop() as string;
      const namespace = parts.length > 0 ? parts.join("/") : undefined;
      const attributesScope = `${baseClass.i18nScope}.errors.models`;

      if (namespace) {
        defaults = baseClass
          .lookupAncestors()
          .map((klass) => [
            `:${attributesScope}.${klass.modelName.i18nKey}/${namespace}.attributes.${attributeName}.format`,
            `:${attributesScope}.${klass.modelName.i18nKey}/${namespace}.format`,
          ]);
      } else {
        defaults = baseClass
          .lookupAncestors()
          .map((klass) => [
            `:${attributesScope}.${klass.modelName.i18nKey}.attributes.${attributeName}.format`,
            `:${attributesScope}.${klass.modelName.i18nKey}.format`,
          ]);
      }

      defaults = defaults.flat(Infinity);
    } else {
      defaults = [];
    }

    defaults.push(":errors.format");
    defaults.push("%{attribute} %{message}");

    let attrName: string = humanize(
      underscore(attribute.replace(/\.base$/, "").replace(/\./g, "_")),
    );
    attrName = baseClass.humanAttributeName(attribute, {
      default: attrName,
      base,
    });

    return I18n.t(defaults.shift() as TranslateKey, {
      default: defaults,
      attribute: attrName,
      message,
    }) as string;
  }

  static generateMessage(
    attribute: string,
    type: string,
    base: ModelBase,
    options: Record<string, unknown>,
  ): string;
  static generateMessage(
    attribute: string,
    type: string,
    base: ValidatableBase,
    options: Record<string, unknown>,
  ): string {
    const msgOpt = options.message;
    if (typeof msgOpt === "string" && msgOpt.startsWith(":")) {
      const { message: _msg, ...rest } = options;
      type = msgOpt;
      options = rest;
    }
    const typeName = type.slice(1);

    const value = attribute !== ":base" ? base.readAttributeForValidation(attribute) : null;

    options = {
      model: base.modelName.human(),
      attribute: base.constructor.humanAttributeName(
        isSymbol(attribute) ? symbolToS(attribute) : attribute,
        { base },
      ),
      value,
      object: base,
      ...options,
    };

    let defaults: unknown[];
    if (rbObjRespondTo(base.constructor, "i18nScope")) {
      const i18nScope = base.constructor.i18nScope;
      attribute = (isSymbol(attribute) ? symbolToS(attribute) : toS(attribute)).replace(
        /\[\d+\]/g,
        "",
      );

      defaults = base.constructor
        .lookupAncestors()
        .flatMap((klass) => [
          `:${i18nScope}.errors.models.${klass.modelName.i18nKey}.attributes.${attribute}.${typeName}`,
          `:${i18nScope}.errors.models.${klass.modelName.i18nKey}.${typeName}`,
        ]);
      defaults.push(`:${i18nScope}.errors.messages.${typeName}`);

      if (options.message == null || options.message === false) {
        const translation = kernelCatch(":exception", () =>
          I18n.translate(defaults[0] as TranslateKey, {
            ...options,
            default: defaults.slice(1),
            throw: true,
          }),
        );
        if (!(translation instanceof MissingTranslation) && translation != null) {
          return translation as string;
        }
      }
    } else {
      defaults = [];
    }

    defaults.push(
      `:errors.attributes.${isSymbol(attribute) ? symbolToS(attribute) : toS(attribute)}.${typeName}`,
    );
    defaults.push(`:errors.messages.${typeName}`);

    const key = defaults.shift();
    if (options.message != null && options.message !== false) {
      defaults = [options.message];
      delete options.message;
    }
    options.default = defaults;

    return I18n.translate(key as TranslateKey, options) as string;
  }

  constructor(
    base: ModelBase,
    attribute: string,
    type: string | null = ":invalid",
    options: Record<string, unknown> = {},
  ) {
    this.base = base;
    this.attribute = attribute;
    this.rawType = type;
    this.type = type ?? ":invalid";
    this.options = options;
  }

  initializeDup(_other: Error): void {
    this.attribute = rbObjDup(this.attribute);
    this.rawType = rbObjDup(this.rawType);
    this.type = rbObjDup(this.type);
    this.options = deepDup(this.options);
  }

  get message(): string | null {
    if (this.rawType != null && this.rawType.startsWith(":")) {
      return Error.generateMessage(
        this.attribute,
        this.rawType,
        this.base,
        except(this.options, ...CALLBACKS_OPTIONS),
      );
    }
    return this.rawType;
  }

  get details(): Record<string, unknown> {
    return {
      error: this.rawType,
      ...except(this.options, ...CALLBACKS_OPTIONS, ...MESSAGE_OPTIONS),
    };
  }

  get detail(): Record<string, unknown> {
    return this.details;
  }

  get fullMessage(): string | null {
    return (this.constructor as typeof Error).fullMessage(this.attribute, this.message, this.base);
  }

  match(
    attribute: string,
    type: string | null = null,
    options: Record<string, unknown> = {},
  ): boolean {
    if (this.attribute !== attribute || (type != null && this.type !== type)) {
      return false;
    }

    for (const [key, value] of Object.entries(options)) {
      if (!optionsEqual(this.options[key], value)) {
        return false;
      }
    }

    return true;
  }

  strictMatch(attribute: string, type: string, options?: Record<string, unknown>): boolean {
    if (!this.match(attribute, type)) return false;

    return optionsEqual(
      options ?? {},
      except(this.options, ...CALLBACKS_OPTIONS, ...MESSAGE_OPTIONS),
    );
  }

  equals(other: Error): boolean {
    return (
      other instanceof this.constructor &&
      optionsEqual(this.attributesForHash(), other.attributesForHash())
    );
  }

  declare eql: Error["equals"];

  hash(): number {
    return rbHash(this.attributesForHash());
  }

  /** @internal */
  protected attributesForHash(): [ModelBase, string, string | null, Record<string, unknown>] {
    return [this.base, this.attribute, this.rawType, except(this.options, ...CALLBACKS_OPTIONS)];
  }

  /** @noRailsEquivalent PERMANENT */
  encodeWith(coder: Psych.Coder): void {
    for (const iv of rbObjInstanceVariables(this)) {
      coder[iv.slice(1)] = dataSymbols(iv, rbObjIvarGet(this, iv));
    }
  }

  /** @noRailsEquivalent PERMANENT */
  initWith(coder: Psych.Coder): void {
    for (const [key, value] of Object.entries(coder)) {
      rbObjIvarSet(this, `@${key}`, codeSymbols(`@${key}`, value));
    }
  }

  inspect(): string {
    return `#<${rbModName(this.constructor) ?? ""} attribute=${isSymbol(this.attribute) ? symbolToS(this.attribute) : toS(this.attribute)}, type=${isSymbol(this.type) ? symbolToS(this.type) : toS(this.type)}, options=${rbInspect(this.options)}>`;
  }
}

Error.prototype.eql = Error.prototype.equals;

rbDefineAllocFunc(Error, (klass) => Object.create(klass.prototype) as Error);
rbMarshalDefineCompat(
  Error,
  RObject,
  (error) => {
    const object = new RObject();
    for (const iv of rbObjInstanceVariables(error)) {
      rbObjIvarSet(object, iv, dataSymbols(iv, rbObjIvarGet(error, iv)));
    }
    return object;
  },
  (error, object) => {
    for (const iv of rbObjInstanceVariables(object)) {
      rbObjIvarSet(error, iv, codeSymbols(iv, rbObjIvarGet(object, iv)));
    }
  },
);

ActiveModel.Error = Error;

runLoadHooks("active_model_error", Error);

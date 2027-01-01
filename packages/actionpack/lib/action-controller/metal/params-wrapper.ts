import { ActionController } from "../../namespaces.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { deleteAt, flatten, rbFArray } from "@blazetrails/ruby-compat/array";
import { except, slice } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest, toS } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import { Struct } from "@blazetrails/ruby-compat/struct";

import {
  Concern,
  any,
  classAttribute,
  classify,
  demodulize,
  extend,
  isAnonymous,
  isPlainObject,
  safeConstantize,
  singularize,
  underscore,
} from "@blazetrails/activesupport";

import { ParseError } from "../../action-dispatch/http/parameters.js";

/** @internal */
export const EXCLUDE_PARAMETERS = ["authenticity_token", "_method", "utf8"];

export class Options extends Struct.new("name", "format", "include", "exclude", "klass", "model") {
  declare format: string[];
  declare exclude: string[] | null;
  declare klass: WrapperHostClass | null;
  private includeSet: boolean;
  private nameSet: boolean;

  static fromHash(hash: WrapParametersOptions): Options {
    const name = hash.name ?? null;
    const format = rbFArray(hash.format) as string[];
    const include =
      hash.include != null && hash.include !== false
        ? rbFArray(hash.include).map((attr) => (isSymbol(attr) ? symbolToS(attr) : toS(attr)))
        : null;
    const exclude =
      hash.exclude != null && hash.exclude !== false
        ? rbFArray(hash.exclude).map((attr) => (isSymbol(attr) ? symbolToS(attr) : toS(attr)))
        : null;
    return new Options(name, format, include, exclude, null, null);
  }

  constructor(
    name: string | false | null,
    format: string[],
    include: string[] | null,
    exclude: string[] | null,
    klass: WrapperHostClass | null,
    model: unknown,
  ) {
    super(name, format, include, exclude, klass, model);
    this.includeSet = include != null;
    this.nameSet = rtest(name);
  }

  get model(): unknown {
    const model = super.model;
    return rtest(model) ? model : (this.model = this._defaultWrapModel());
  }

  set model(model: unknown) {
    super.model = model;
  }

  get include(): string[] | null {
    if (this.includeSet) return super.include as string[] | null;

    const m = this.model as WrapModel | null;
    this.includeSet = true;

    if (!(super.include != null || this.exclude != null)) {
      if (rbObjRespondTo(m, "attributeNames") && any(m!.attributeNames!())) {
        this.include = m!.attributeNames!();

        if (
          rbObjRespondTo(m, "storedAttributes") &&
          Object.keys(m!.storedAttributes!()).length > 0
        ) {
          this.include = this.include.concat(
            flatten(Object.values(m!.storedAttributes!())).map((attr) => toS(attr)),
          );
        }

        if (rbObjRespondTo(m, "attributeAliases") && any(Object.keys(m!.attributeAliases!))) {
          this.include = this.include.concat(Object.keys(m!.attributeAliases!));
        }

        if (
          rbObjRespondTo(m, "nestedAttributesOptions") &&
          any(Object.keys(m!.nestedAttributesOptions!))
        ) {
          this.include = this.include.concat(
            Object.keys(m!.nestedAttributesOptions!).map((key) => toS(key).concat("_attributes")),
          );
        }

        return this.include;
      }
    }
    return null;
  }

  set include(include: string[] | null) {
    super.include = include;
  }

  get name(): string | null {
    if (this.nameSet) return super.name as string | null;

    const m = this.model as WrapModel | null;
    this.nameSet = true;

    if (!(rtest(super.name) || isAnonymous(this.klass!))) {
      return (this.name =
        m != null ? underscore(demodulize(toS(m))) : singularize(this.klass!.controllerName()!));
    }
    return null;
  }

  set name(name: string | null) {
    super.name = name;
  }

  private _defaultWrapModel(): unknown {
    if (isAnonymous(this.klass!)) return null;
    let modelName = classify(
      rbStrSend(this.klass!.name, "deleteSuffix", "Controller")[0] as string,
    );
    let modelKlass: unknown;

    do {
      if ((modelKlass = safeConstantize(modelName) ?? null) != null) {
        void modelKlass;
      } else {
        const namespaces = modelName.split("::");
        deleteAt(namespaces, -2);
        if ((namespaces.at(-1) ?? null) === modelName) break;
        modelName = namespaces.join("::");
      }
    } while (modelKlass == null);

    return modelKlass;
  }
}

/** @internal */
export interface WrapModel {
  attributeNames?(): string[];
  storedAttributes?(): Record<string, unknown[]>;
  attributeAliases?: Record<string, unknown>;
  nestedAttributesOptions?: Record<string, unknown>;
}

/** @internal */
export interface ParamsWrapperHost {
  request: {
    hasContentType(): unknown;
    contentMimeType: { ref(): string | null } | null;
    requestParameters: Record<string, unknown>;
    filteredParameters(): Record<string, unknown>;
    parameters: Record<string, unknown>;
  };
  _wrapperOptions: Options;
  _wrapperKey(): string | null;
  _wrapperFormats(): string[];
  _wrapParameters(parameters: Record<string, unknown>): Record<string, unknown>;
  _extractParameters(parameters: Record<string, unknown>): Record<string, unknown>;
  _wrapperEnabled(): boolean;
  _performParameterWrapping(): void;
}

/** @internal */
export interface WrapperHostClass {
  name: string;
  controllerName(): string | null;
  _wrapperOptions: Options;
}

/** @internal */
export function _setWrapperOptions(
  this: { _wrapperOptions: Options },
  options: WrapParametersOptions,
): void {
  this._wrapperOptions = Options.fromHash(options);
}

type WrapModelClass = (abstract new (...args: never[]) => unknown) & WrapModel;

export type WrapParametersOptions = {
  name?: string | false | null;
  format?: string | readonly string[] | null;
  include?: string | readonly string[] | false | null;
  exclude?: string | readonly string[] | false | null;
};

export function wrapParameters(
  this: WrapperHostClass,
  nameOrModelOrOptions: WrapParametersOptions | WrapModelClass | string | false | null | undefined,
  options: WrapParametersOptions = {},
): void {
  let model: unknown = null;

  if (isPlainObject(nameOrModelOrOptions)) {
    options = nameOrModelOrOptions;
  } else if (nameOrModelOrOptions === false) {
    options = { ...options, format: [] };
  } else if (typeof nameOrModelOrOptions === "string") {
    options = { ...options, name: nameOrModelOrOptions };
  } else {
    model = nameOrModelOrOptions;
  }

  const opts = Options.fromHash({ ...slice(this._wrapperOptions.toH(), "format"), ...options });
  opts.model = model;
  opts.klass = this;

  this._wrapperOptions = opts;
}

/** @internal */
export function inheritedParamsWrapper(this: WrapperHostClass): void {
  if (any(this._wrapperOptions.format)) {
    const params = rbObjDup(this._wrapperOptions);
    params.klass = this;
    this._wrapperOptions = params;
  }
}

export const ClassMethods = { _setWrapperOptions, wrapParameters };

const INHERITED = Symbol("inherited");

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function deferInherited(this: WrapperHostClass): void {
  const wrapperOptions = Object.getOwnPropertyDescriptor(this, "_wrapperOptions")!;
  Object.defineProperty(this, "_wrapperOptions", {
    ...wrapperOptions,
    get(this: WrapperHostClass) {
      if (!Object.hasOwn(this, "_wrapperOptions") && !Object.hasOwn(this, INHERITED)) {
        Object.defineProperty(this, INHERITED, { value: true });
        inheritedParamsWrapper.call(this);
      }
      return wrapperOptions.get!.call(this);
    },
  });
}

/** @internal */
export async function processAction(this: ParamsWrapperHost, ...args: unknown[]): Promise<unknown> {
  if (this._wrapperEnabled()) this._performParameterWrapping();
  return await rbCallSuper(this, processAction, ...args);
}

/** @internal */
export function _wrapperKey(this: ParamsWrapperHost): string | null {
  return this._wrapperOptions.name;
}

/** @internal */
export function _wrapperFormats(this: ParamsWrapperHost): string[] {
  return this._wrapperOptions.format;
}

/** @internal */
export function _extractParameters(
  this: ParamsWrapperHost,
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  const includeOnly = this._wrapperOptions.include;
  if (includeOnly != null) {
    return slice(parameters, ...includeOnly);
  } else if (this._wrapperOptions.exclude != null) {
    const exclude = this._wrapperOptions.exclude.concat(EXCLUDE_PARAMETERS);
    return except(parameters, ...exclude);
  } else {
    return except(parameters, ...EXCLUDE_PARAMETERS);
  }
}

/** @internal */
export function _wrapParameters(
  this: ParamsWrapperHost,
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  return { [this._wrapperKey()!]: this._extractParameters(parameters) };
}

/** @internal */
export function _wrapperEnabled(this: ParamsWrapperHost): boolean {
  try {
    if (this.request.hasContentType() == null) return false;

    const ref = this.request.contentMimeType!.ref();

    return (
      this._wrapperFormats().includes(ref!) &&
      this._wrapperKey() != null &&
      !Object.hasOwn(this.request.parameters, this._wrapperKey()!)
    );
  } catch (err) {
    if (err instanceof ParseError) return false;
    throw err;
  }
}

/** @internal */
export function _performParameterWrapping(this: ParamsWrapperHost): void {
  const wrappedHash = this._wrapParameters(this.request.requestParameters);
  const wrappedKeys = Object.keys(this.request.requestParameters);
  const wrappedFilteredHash = this._wrapParameters(
    slice(this.request.filteredParameters(), ...wrappedKeys),
  );

  Object.assign(this.request.parameters, wrappedHash);
  Object.assign(this.request.requestParameters, wrappedHash);

  Object.assign(this.request.filteredParameters(), wrappedFilteredHash);
}

export const ParamsWrapper = {
  ClassMethods,
  processAction,
  _wrapperKey,
  _wrapperFormats,
  _wrapParameters,
  _extractParameters,
  _wrapperEnabled,
  _performParameterWrapping,
};
extend(ParamsWrapper, Concern);
Concern.included.call(ParamsWrapper, null, function (this: object) {
  classAttribute.call(this, "_wrapperOptions", { default: Options.fromHash({ format: [] }) });
  deferInherited.call(this as WrapperHostClass);
});

ActionController.ParamsWrapper = ParamsWrapper;

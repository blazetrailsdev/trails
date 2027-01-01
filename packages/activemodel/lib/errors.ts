import {
  deepDup,
  include,
  presence,
  ToJsonWithActiveSupportEncoder,
} from "@blazetrails/activesupport";
import { Enumerable, groupBy } from "@blazetrails/ruby-compat/enumerable";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { type Hash, transformValues } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import {
  rbInspect,
  rbDeclareIvar,
  rbModName,
  rbObjAsString,
  toSym,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Error as ActiveModelError } from "./error.js";
import { NestedError } from "./nested-error.js";
import { ActiveModel } from "./namespaces.js";

export type ErrorDetail = ActiveModelError;

export type ErrorDetailHash = { error: string; [k: string]: unknown };

const EMPTY_ARRAY: readonly never[] = new Proxy(Object.freeze([]), {
  set(target): boolean {
    throw new FrozenError(`can't modify frozen Array: ${rbInspect(target)}`, { receiver: target });
  },
  deleteProperty(target): boolean {
    throw new FrozenError(`can't modify frozen Array: ${rbInspect(target)}`, { receiver: target });
  },
});

type ErrorMessageBlock<TBase> = (record: TBase | null, options: Record<string, unknown>) => string;

export type ErrorOptions<TBase extends object = object> = {
  message?: string | ErrorMessageBlock<TBase> | false | null;
  if?: unknown;
  unless?: unknown;
  on?: string | readonly string[] | null;
  allowNil?: boolean | null;
  allowBlank?: boolean | null;
  strict?: boolean | (new (message?: string) => globalThis.Error) | null;
} & Record<string, unknown>;

export class Errors<TBase extends object = object> {
  private _errors: ActiveModelError[] = [];
  private _base: TBase | null;

  each(fn: (error: ActiveModelError) => void): ActiveModelError[] {
    for (const error of this._errors) fn(error);
    return this._errors;
  }

  clear(): void {
    this._errors.length = 0;
  }

  isEmpty(): boolean {
    return this._errors.length === 0;
  }

  get size(): number {
    return this._errors.length;
  }

  uniqBang(): void {
    this._errors = this._errors.filter(
      (error, i) => this._errors.findIndex((other) => error.equals(other)) === i,
    );
  }

  get errors(): ActiveModelError[] {
    return this._errors;
  }

  get objects(): ActiveModelError[] {
    return this.errors;
  }

  constructor(base: TBase | null) {
    this._base = base;
  }

  initializeDup(other: Errors<TBase>): void {
    this._errors = deepDup(other.errors);
  }

  copyBang<U extends object>(other: Errors<U>): void {
    this._errors = deepDup(other._errors);
    this._errors.forEach((error) => {
      error.base = this._base;
    });
  }

  import(
    error: ActiveModelError,
    overrideOptions: { attribute?: string; type?: string } = {},
  ): void {
    overrideOptions = rbObjDup(overrideOptions);
    for (const key of ["attribute", "type"] as const) {
      if (Object.hasOwn(overrideOptions, key)) {
        overrideOptions[key] = toSym(overrideOptions[key]);
      }
    }
    this._errors.push(new NestedError(this._base, error, overrideOptions));
  }

  mergeBang<U extends object>(other: Errors<U>): ActiveModelError[] {
    if (Object.is(other, this)) return this.errors;

    const errors = other.errors;
    for (const error of errors) {
      this.import(error);
    }
    return errors;
  }

  where(
    attribute: string,
    type?: string | ((record: TBase | null, options: Record<string, unknown>) => string),
    options?: ErrorOptions<TBase>,
  ): ActiveModelError[] {
    const [normAttr, normType, normOpts] = this.normalizeArguments(attribute, type, options);
    return this._errors.filter((e) => e.match(normAttr, normType, normOpts));
  }

  isInclude(attribute: string): boolean {
    return this._errors.some((e) => e.match(toSym(attribute)));
  }

  hasKey(attribute: string): boolean {
    return this.isInclude(attribute);
  }

  isKey(attribute: string): boolean {
    return this.isInclude(attribute);
  }

  delete(attribute: string, type?: string, options?: ErrorOptions<TBase>): string[] | null {
    [attribute, type, options] = this.normalizeArguments(attribute, type, options);
    const matches = this.where(attribute, type, options);
    for (const error of matches) {
      this._errors = this._errors.filter((e) => !rbEqual(e, error));
    }
    return presence(matches.map((error) => error.message)) ?? null;
  }

  get(attribute: string): string[] {
    return this.messagesFor(attribute);
  }

  get attributeNames(): readonly string[] {
    return Object.freeze([...new Set(this._errors.map((e) => e.attribute))]);
  }

  asJson(options: { fullMessages?: boolean | null } | null = null): Hash<symbol, string[]> {
    return this.toHash((options && options["fullMessages"]) as boolean);
  }

  get messages(): Map<symbol, readonly string[]> {
    const hash: Hash<symbol, readonly string[]> = this.toHash();
    hash.setDefault(EMPTY_ARRAY);
    hash.freeze();
    return hash;
  }

  get details(): Map<symbol, ReadonlyArray<ErrorDetailHash>> {
    const hash: Hash<symbol, ReadonlyArray<ErrorDetailHash>> = transformValues(
      this.groupByAttribute(),
      (errors) => errors.map((error) => error.details as ErrorDetailHash),
    );
    hash.setDefault(EMPTY_ARRAY);
    hash.freeze();
    return hash;
  }

  groupByAttribute(): Hash<symbol, ActiveModelError[]> {
    return groupBy(this._errors, (error) => Symbol.for(symbolToS(error.attribute)));
  }

  add(
    attribute: string,
    type:
      | string
      | null
      | ((record: TBase | null, options: Record<string, unknown>) => string) = ":invalid",
    options?: ErrorOptions<TBase>,
  ): ActiveModelError {
    [attribute, type, options] = this.normalizeArguments(attribute, type, options);
    const error = new ActiveModelError(this._base, attribute, type, options);

    let exception = options.strict as
      (new (message?: string) => globalThis.Error) | true | undefined;
    if (exception) {
      if (exception === true) exception = StrictValidationFailed;
      throw new exception(error.fullMessage ?? rbModName(exception));
    }
    this._errors.push(error);
    return error;
  }

  added(
    attribute: string,
    type:
      string | ((record: TBase | null, options: Record<string, unknown>) => string) = ":invalid",
    options?: ErrorOptions<TBase>,
  ): boolean {
    let normType: string;
    [attribute, normType, options] = this.normalizeArguments(attribute, type, options);
    if (normType.startsWith(":")) {
      return this._errors.some((e) => e.strictMatch(attribute, normType, options));
    }
    return this.messagesFor(attribute).includes(normType);
  }

  ofKind(
    attribute: string,
    type:
      string | ((record: TBase | null, options: Record<string, unknown>) => string) = ":invalid",
  ): boolean {
    [attribute, type] = this.normalizeArguments(attribute, type);
    if (type.startsWith(":")) {
      return this.where(attribute, type).length > 0;
    }
    return this.messagesFor(attribute).includes(type);
  }

  get fullMessages(): string[] {
    return this._errors.map((e) => e.fullMessage);
  }

  fullMessagesFor(attribute: string): readonly string[] {
    return Object.freeze(this.where(attribute).map((e) => e.fullMessage));
  }

  messagesFor(attribute: string): string[] {
    return this.where(attribute).map((e) => e.message);
  }

  fullMessage(attribute: string, message: string): string {
    return ActiveModelError.fullMessage(attribute, message, this._base);
  }

  generateMessage(
    attribute: string,
    type: string = ":invalid",
    options: ErrorOptions<TBase> = {},
  ): string {
    return ActiveModelError.generateMessage(attribute, type, this._base, options);
  }

  /** @internal */
  normalizeArguments(
    attribute: string,
    type: string | ((record: TBase | null, options: Record<string, unknown>) => string),
    options?: Record<string, unknown>,
  ): [string, string, Record<string, unknown>];
  /** @internal */
  normalizeArguments(
    attribute: string,
    type: string | null | ((record: TBase | null, options: Record<string, unknown>) => string),
    options?: Record<string, unknown>,
  ): [string, string | null, Record<string, unknown>];
  /** @internal */
  normalizeArguments(
    attribute: string,
    type?: string | ((record: TBase | null, options: Record<string, unknown>) => string),
    options?: Record<string, unknown>,
  ): [string, string | undefined, Record<string, unknown>];
  /** @internal */
  normalizeArguments(
    attribute: string,
    type?: string | null | ((record: TBase | null, options: Record<string, unknown>) => string),
    options?: Record<string, unknown>,
  ): [string, string | null | undefined, Record<string, unknown>] {
    const opts = { ...(options ?? {}) };
    const resolvedType = typeof type === "function" ? type(this._base, opts) : type;
    return [toSym(attribute), resolvedType, opts];
  }

  dup(): this {
    return rbObjDup(this);
  }

  get count(): number {
    return this._errors.length;
  }

  toHash(fullMessages = false): Hash<symbol, string[]> {
    const messageMethod = fullMessages ? "fullMessage" : "message";
    return transformValues(this.groupByAttribute(), (errors) =>
      errors.map((error) => error[messageMethod]),
    );
  }

  toArray(): string[] {
    return this.fullMessages;
  }

  inspect(): string {
    const inspection = rbInspect(this._errors);

    return `#<${rbModName(this.constructor) ?? ""} ${inspection}>`;
  }
}

export interface Errors<TBase extends object = object> extends ToJsonWithActiveSupportEncoder {
  map<R>(block: (error: ActiveModelError) => R): R[];
  first(): ActiveModelError | null;
  first(n: number): ActiveModelError[];
  isAny(block?: (error: ActiveModelError) => unknown): boolean;
  [Symbol.iterator](): IterableIterator<ActiveModelError>;
}

include(Errors, Enumerable);
include(Errors, ToJsonWithActiveSupportEncoder);

export class StrictValidationFailed extends globalThis.Error {
  constructor(message?: string) {
    super(message);
    this.name = "StrictValidationFailed";
  }
}

export class RangeError extends globalThis.RangeError {
  constructor(message?: string) {
    super(message);
    this.name = "RangeError";
  }
}

export class UnknownAttributeError<TRecord extends object = object> extends globalThis.Error {
  readonly record: TRecord;
  readonly attribute: string;

  constructor(record: TRecord, attribute: string) {
    const model = record.constructor?.name ?? "Record";
    super(`unknown attribute '${rbObjAsString(attribute)}' for ${model}.`);
    this.name = "UnknownAttributeError";
    this.record = record;
    this.attribute = attribute;
  }
}

ActiveModel.Errors = Errors;
rbDeclareIvar(Errors, "@errors", "_errors");
rbDeclareIvar(Errors, "@base", "_base");
ActiveModel.RangeError = RangeError;
ActiveModel.StrictValidationFailed = StrictValidationFailed;
ActiveModel.UnknownAttributeError = UnknownAttributeError;

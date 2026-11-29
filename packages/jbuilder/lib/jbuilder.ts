/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Jbuilder's `method_missing` (jbuilder.rb's `alias_method :method_missing, :set!`); the interface's index signature is how the prototype-chain Proxy surfaces on the type side. */
import { deepMerge, isPlainObject } from "@blazetrails/activesupport/hash-utils";
import { ToJsonWithActiveSupportEncoder } from "@blazetrails/activesupport";
import {
  PROTOCOL_PROBES,
  isEmpty,
  rbEqual,
  rbFSend,
  rbObjRespondTo,
  toA,
  TopLevel,
  constSet,
} from "@blazetrails/ruby-compat";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { isStruct } from "@blazetrails/ruby-compat/struct";
import { Blank } from "./blank.js";
import { ArrayError, MergeError, NullError } from "./errors.js";
import { KeyFormatter } from "./key-formatter.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

type Attributes = Record<string, unknown> | unknown[] | Blank | null;
type Block = (...args: never[]) => unknown;

export interface JbuilderOptions {
  keyFormatter?: KeyFormatter | null;
  ignoreNil?: boolean;
  deepFormatKeys?: boolean;
}

const BLANK = new Blank();

export class Jbuilder {
  static readonly VERSION = VERSION;
  static readonly Blank = Blank;
  static readonly KeyFormatter = KeyFormatter;
  static readonly NullError = NullError;
  static readonly ArrayError = ArrayError;
  static readonly MergeError = MergeError;
  static readonly BLANK = BLANK;

  static _keyFormatter: KeyFormatter | null = null;
  static _ignoreNil = false;
  static _deepFormatKeys = false;

  protected _attributes: Attributes;
  protected _keyFormatter: KeyFormatter | null;
  protected _ignoreNil: boolean;
  protected _deepFormatKeys: boolean;

  constructor(
    ...args: [JbuilderOptions?, ((json: Jbuilder) => unknown)?] | [((json: Jbuilder) => unknown)?]
  ) {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (json: Jbuilder) => unknown) : undefined;
    const {
      keyFormatter = Jbuilder._keyFormatter,
      ignoreNil = Jbuilder._ignoreNil,
      deepFormatKeys = Jbuilder._deepFormatKeys,
    } = (args[0] as JbuilderOptions | undefined) ?? {};
    this._attributes = {};
    this._keyFormatter = keyFormatter;
    this._ignoreNil = ignoreNil;
    this._deepFormatKeys = deepFormatKeys;

    if (block) block(this);
  }

  static encode(...args: ConstructorParameters<typeof Jbuilder>): string {
    return new this(...args).targetBang();
  }

  setBang(key: unknown, ...args: unknown[]): unknown {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const value = args.length > 0 ? args.shift() : BLANK;
    let result: unknown;
    if (block) {
      if (!this._isBlank(value)) {
        result = this._scope(() => this.arrayBang(value, block));
      } else {
        result = this._mergeBlock(key, () => block(this as never));
      }
    } else if (args.length === 0) {
      if (value instanceof Jbuilder) {
        result = this._formatKeys(value.attributesBang());
      } else {
        result = this._formatKeys(value);
      }
    } else if (this._isCollection(value)) {
      result = this._scope(() => this.arrayBang(value, ...args));
    } else {
      result = this._mergeBlock(key, () => this._extract(value, args));
    }

    return this._setValue(key, result);
  }

  keyFormatBang(...args: unknown[]): KeyFormatter {
    return (this._keyFormatter = new KeyFormatter(...args));
  }

  static keyFormat(...args: unknown[]): KeyFormatter {
    return (Jbuilder._keyFormatter = new KeyFormatter(...args));
  }

  ignoreNilBang(value = true): boolean {
    return (this._ignoreNil = value);
  }

  static ignoreNil(value = true): boolean {
    return (Jbuilder._ignoreNil = value);
  }

  deepFormatKeysBang(value = true): boolean {
    return (this._deepFormatKeys = value);
  }

  static deepFormatKeys(value = true): boolean {
    return (Jbuilder._deepFormatKeys = value);
  }

  childBang(block: (json: this) => unknown): unknown[] {
    if (!Array.isArray(this._attributes)) this._attributes = [];
    const attributes = this._attributes;
    attributes.push(this._scope(() => block(this)));
    return attributes;
  }

  arrayBang(...args: unknown[]): unknown {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const collection = args.length > 0 ? args.shift() : [];
    const attributes = args;
    let array: unknown;
    if (collection == null) {
      array = [];
    } else if (block) {
      array = this._mapCollection(collection, block);
    } else if (attributes.length > 0) {
      array = this._mapCollection(collection, (element: unknown) =>
        this._extract(element, attributes),
      );
    } else {
      array = this._formatKeys(toA(collection as unknown[]));
    }

    return (this._attributes = this._mergeValues(this._attributes, array) as Attributes);
  }

  extractBang(object: unknown, ...attributes: unknown[]): void {
    this._extract(object, attributes);
  }

  call(object: unknown, ...args: unknown[]): unknown {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    if (block) {
      return this.arrayBang(object, block);
    } else {
      return this._extract(object, args);
    }
  }

  nilBang(): null {
    return (this._attributes = null);
  }

  nullBang(): null {
    return this.nilBang();
  }

  attributesBang(): Attributes {
    return this._attributes;
  }

  mergeBang(object: unknown): unknown {
    const hashOrArray = object instanceof Jbuilder ? object.attributesBang() : object;
    return (this._attributes = this._mergeValues(
      this._attributes,
      this._formatKeys(hashOrArray),
    ) as Attributes);
  }

  targetBang(): string {
    return ToJsonWithActiveSupportEncoder.toJSON.call(this._attributes as never);
  }

  /** @internal */
  methodMissing(name: string, ...args: unknown[]): unknown {
    return this.setBang(name, ...args);
  }

  /** @internal */
  protected _extract(object: unknown, attributes: unknown[]): void {
    if (isPlainObject(object)) {
      this._extractHashValues(object, attributes);
    } else {
      this._extractMethodValues(object, attributes);
    }
  }

  /** @internal */
  protected _extractHashValues(object: Record<string, unknown>, attributes: unknown[]): void {
    attributes.forEach((key) =>
      this._setValue(key, this._formatKeys(fetch(object, key as string))),
    );
  }

  /** @internal */
  protected _extractMethodValues(object: unknown, attributes: unknown[]): void {
    attributes.forEach((key) => this._setValue(key, this._formatKeys(rbFSend(object, key))));
  }

  /** @internal */
  protected _mergeBlock(key: unknown, block: () => unknown): unknown {
    const currentValue = this._isBlank()
      ? BLANK
      : Object.hasOwn(this._attributes as object, this._key(key))
        ? (this._attributes as Record<string, unknown>)[this._key(key)]
        : BLANK;
    if (currentValue == null) throw NullError.build(key);
    const newValue = this._scope(block);
    return this._mergeValues(currentValue, newValue);
  }

  /** @internal */
  protected _mergeValues(currentValue: unknown, updates: unknown): unknown {
    if (this._isBlank(updates)) {
      return currentValue;
    } else if (
      this._isBlank(currentValue) ||
      updates == null ||
      (isEmpty(currentValue as object) && Array.isArray(updates))
    ) {
      return updates;
    } else if (Array.isArray(currentValue) && Array.isArray(updates)) {
      return [...currentValue, ...updates];
    } else if (isPlainObject(currentValue) && isPlainObject(updates)) {
      return deepMerge(currentValue, updates);
    } else {
      throw MergeError.build(currentValue, updates);
    }
  }

  /** @internal */
  protected _key(key: unknown): string {
    if (this._keyFormatter) {
      return this._keyFormatter.format(key);
    } else {
      return String(key);
    }
  }

  /** @internal */
  protected _formatKeys(hashOrArray: unknown): unknown {
    if (!this._deepFormatKeys) return hashOrArray;

    if (Array.isArray(hashOrArray)) {
      return hashOrArray.map((value) => this._formatKeys(value));
    } else if (isPlainObject(hashOrArray)) {
      return Object.fromEntries(
        Object.entries(hashOrArray).map(([k, v]) => [this._key(k), this._formatKeys(v)]),
      );
    } else {
      return hashOrArray;
    }
  }

  /** @internal */
  protected _setValue(key: unknown, value: unknown): unknown {
    if (this._attributes == null) throw NullError.build(key);
    if (Array.isArray(this._attributes)) throw ArrayError.build(key);
    if ((this._ignoreNil && value == null) || this._isBlank(value)) return undefined;
    if (this._isBlank()) this._attributes = {};
    return ((this._attributes as Record<string, unknown>)[this._key(key)] = value);
  }

  /** @internal */
  protected _mapCollection(collection: unknown, block: Block): unknown[] {
    return (collection as { map(fn: (element: unknown) => unknown): unknown[] })
      .map((element: unknown) => this._scope(() => block(element as never)))
      .filter((element) => element !== BLANK);
  }

  /** @internal */
  protected _scope(block: () => unknown): Attributes {
    const [parentAttributes, parentFormatter, parentDeepFormatKeys] = [
      this._attributes,
      this._keyFormatter,
      this._deepFormatKeys,
    ];
    this._attributes = BLANK;
    try {
      block();
      return this._attributes;
    } finally {
      [this._attributes, this._keyFormatter, this._deepFormatKeys] = [
        parentAttributes,
        parentFormatter,
        parentDeepFormatKeys,
      ];
    }
  }

  /** @internal */
  protected _isCollection(object: unknown): boolean {
    return rbObjRespondTo(object, "map") && rbObjRespondTo(object, "count") && !isStruct(object);
  }

  /** @internal */
  protected _isBlank(value: unknown = this._attributes): boolean {
    return rbEqual(BLANK, value);
  }
}

export interface Jbuilder {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

Object.setPrototypeOf(
  Jbuilder.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(Jbuilder.prototype) as object) as object, {
    get(target, prop, receiver: Jbuilder) {
      if (
        typeof prop === "symbol" ||
        prop in target ||
        PROTOCOL_PROBES.has(prop) ||
        Object.hasOwn(receiver, "constructor")
      ) {
        return Reflect.get(target, prop, receiver);
      }
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    },
  }),
);

constSet(TopLevel, "Jbuilder", Jbuilder);

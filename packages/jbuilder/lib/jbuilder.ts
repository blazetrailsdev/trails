import { deepMerge, isPlainObject } from "@blazetrails/activesupport/hash-utils";
import { isPresent, ToJsonWithActiveSupportEncoder } from "@blazetrails/activesupport";
import { aryDelete, toA } from "@blazetrails/ruby-compat/array";
import { constSet, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { File } from "@blazetrails/ruby-compat/file";
import { LOAD_PATH, registerRailtie } from "@blazetrails/ruby-compat/load";
import { isStruct } from "@blazetrails/ruby-compat/struct";
import { Blank } from "./blank.js";
import { ArrayError, MergeError, NullError } from "./errors.js";
import { KeyFormatter } from "./key-formatter.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";
import "./constants.excluded.generated.js";

type Attributes = Record<string, unknown> | unknown[] | Blank | null;
type Block = { call(value?: unknown): unknown }["call"];
export type ElementBlock<C> = {
  call(element: NonNullable<C> extends Iterable<infer E> ? E : unknown): unknown;
}["call"];

type NewArguments<T, A extends unknown[]> = A extends unknown[]
  ? [...A, ((json: T) => unknown)?]
  : never;

export interface JbuilderOptions {
  keyFormatter?: KeyFormatter | null;
  ignoreNil?: boolean;
  deepFormatKeys?: boolean;
}

const BLANK = Object.freeze(new Blank());
const EMPTY_ARRAY = Object.freeze([]) as unknown as unknown[];

export class Jbuilder {
  static readonly VERSION = VERSION;
  static readonly Blank = Blank;
  static readonly KeyFormatter = KeyFormatter;
  static readonly NullError = NullError;
  static readonly ArrayError = ArrayError;
  static readonly MergeError = MergeError;
  /** @internal */
  protected static readonly BLANK = BLANK;
  /** @internal */
  protected static readonly EMPTY_ARRAY = EMPTY_ARRAY;

  /** @internal */
  static _keyFormatter: KeyFormatter | null = null;
  /** @internal */
  static _ignoreNil = false;
  /** @internal */
  static _deepFormatKeys = false;

  protected _attributes: Attributes;
  protected _keyFormatter: KeyFormatter | null;
  protected _ignoreNil: boolean;
  protected _deepFormatKeys: boolean;

  protected constructor({
    keyFormatter = Jbuilder._keyFormatter,
    ignoreNil = Jbuilder._ignoreNil,
    deepFormatKeys = Jbuilder._deepFormatKeys,
  }: JbuilderOptions = {}) {
    this._attributes = {};
    this._keyFormatter = keyFormatter;
    this._ignoreNil = ignoreNil;
    this._deepFormatKeys = deepFormatKeys;
  }

  static new<T extends Jbuilder>(
    this: { prototype: T },
    ...args: NewArguments<T, [JbuilderOptions?] | []>
  ): Promise<T>;
  static new<T extends Jbuilder, A extends unknown[] = never>(
    this: { prototype: T },
    ...args: NewArguments<T, [A][A extends unknown ? 0 : never]>
  ): Promise<T>;
  static async new<T extends Jbuilder>(this: { prototype: T }, ...args: unknown[]): Promise<T> {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (json: T) => unknown) : undefined;
    const json = rbClassNewInstance<T>(this, ...args);

    if (block) await block(json);
    return json;
  }

  static async encode(
    ...args: [JbuilderOptions?, ((json: Jbuilder) => unknown)?] | [((json: Jbuilder) => unknown)?]
  ): Promise<string> {
    return (await this.new(...(args as []))).targetBang();
  }

  setBang(key: unknown, block: (json: this) => unknown): Promise<unknown>;
  setBang<C>(key: unknown, collection: C, block: ElementBlock<C>): Promise<unknown>;
  setBang(key: unknown, ...args: unknown[]): Promise<unknown>;
  async setBang(key: unknown, ...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const value = args.length > 0 ? args.shift() : BLANK;
    return await this._set(key, value, args, block);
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

  async childBang(block: (json: this) => unknown): Promise<unknown[]> {
    if (!Array.isArray(this._attributes)) this._attributes = [];
    const attributes = this._attributes;
    attributes.push(await this._scope(() => block(this)));
    return attributes;
  }

  arrayBang<C>(collection: C, block: ElementBlock<C>): Promise<unknown>;
  arrayBang(...args: unknown[]): Promise<unknown>;
  async arrayBang(...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const collection = args.length > 0 ? args.shift() : EMPTY_ARRAY;
    return await this._array(collection, args, block);
  }

  extractBang(object: unknown, ...attributes: unknown[]): void {
    this._extract(object, attributes);
  }

  call<C>(object: C, block: ElementBlock<C>): Promise<unknown>;
  call(object: unknown, ...args: unknown[]): Promise<unknown>;
  async call(object: unknown, ...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    if (block) {
      return await this._array(object, null, block);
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
    return ToJsonWithActiveSupportEncoder.toJSON.call(this._attributes);
  }

  /** @internal */
  async methodMissing(name: string, ...args: unknown[]): Promise<unknown> {
    return await this.setBang(name, ...args);
  }

  /** @internal */
  protected async _set(
    key: unknown,
    value: unknown = BLANK,
    attributes: unknown[] | null = null,
    block?: Block,
  ): Promise<unknown> {
    let result: unknown;
    if (block) {
      if (this._isBlank(value)) {
        result = await this._mergeBlock(key, block);
      } else {
        result = await this._scope(() => this._array(value, null, block));
      }
    } else if (attributes!.length === 0) {
      if (value instanceof Jbuilder) {
        result = this._formatKeys(value.attributesBang());
      } else {
        result = this._formatKeys(value);
      }
    } else if (this._isCollection(value)) {
      result = await this._scope(() => this._array(value, attributes));
    } else {
      result = await this._mergeBlock(key, () => this._extract(value, attributes!));
    }

    return this._setValue(key, result);
  }

  /** @internal */
  protected async _array(
    collection: unknown = EMPTY_ARRAY,
    attributes: unknown[] | null = null,
    block?: Block,
  ): Promise<unknown> {
    let array: unknown;
    if (collection == null) {
      array = EMPTY_ARRAY;
    } else if (block) {
      array = await this._mapCollection(collection, block);
    } else if (isPresent(attributes)) {
      array = await this._mapCollection(collection, (element: unknown) =>
        this._extract(element, attributes!),
      );
    } else {
      array = this._formatKeys(toA(collection as unknown[]));
    }

    return (this._attributes = this._mergeValues(this._attributes, array) as Attributes);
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
  protected async _mergeBlock(key: unknown, block: Block): Promise<unknown> {
    const currentValue = this._isBlank()
      ? BLANK
      : Object.hasOwn(this._attributes as object, this._key(key))
        ? (this._attributes as Record<string, unknown>)[this._key(key)]
        : BLANK;
    if (currentValue == null) throw NullError.build(key);
    const newValue = await this._scope(() => block(this));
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
  protected async _mapCollection(collection: unknown, block: Block): Promise<unknown[]> {
    const scopes = (collection as { map(fn: (element: unknown) => unknown): unknown[] }).map(
      (element: unknown) => () => this._scope(() => block(element)),
    ) as (() => Promise<Attributes>)[];
    const results: unknown[] = [];
    for (const scope of scopes) results.push(await scope());
    aryDelete(results, BLANK);
    return results;
  }

  /** @internal */
  protected async _scope(block: () => unknown): Promise<Attributes> {
    const [parentAttributes, parentFormatter, parentDeepFormatKeys] = [
      this._attributes,
      this._keyFormatter,
      this._deepFormatKeys,
    ];
    this._attributes = BLANK;
    try {
      await block();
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
      if (typeof prop === "symbol" || prop in target || PROTOCOL_PROBES.has(prop)) {
        return Reflect.get(target, prop, receiver);
      }
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    },
  }),
);

constSet(TopLevel, "Jbuilder", Jbuilder);

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

registerRailtie(() => import("./railtie.js"));

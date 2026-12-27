import { aryIncludes } from "@blazetrails/ruby-compat/array";
import {
  Hash as RbHash,
  eachPair,
  keys as hashKeys,
  rbBlockGivenP,
  type DefaultProc,
} from "@blazetrails/ruby-compat/hash";
import { extend, rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import {
  isPlainHash,
  objRespondToMissing,
  rbModToS,
  rbObjAsString,
  rbObjClass,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Array } from "./array.js";
import { KeyConflictWarning } from "./extensions/key-conflict-warning.js";
import { Hash } from "./hash.js";
import { Hashie } from "./logger.js";
import { Utils } from "./utils.js";

type AnyHash = Record<string, unknown> | Map<unknown, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Value = any;
type MashClass<T> = new (
  sourceHash?: AnyHash | null,
  defaultValue?: unknown,
  blk?: DefaultProc<unknown, Value> | null,
) => T;

const LOOKUP_SETTER = Reflect.get(Object.prototype, "__lookupSetter__") as (key: string) => unknown;
const HASH_DEFAULT = RbHash.prototype.default;
const HASH_DEFAULT_PROC = RbHash.prototype.defaultProc;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _suffixedName(methodName: string): string {
  if (PROTOCOL_PROBES.has(methodName) || KERNEL_METHODS.has(methodName)) return methodName;
  const predicate = /^is([A-Z])([^=?!]*)$/.exec(methodName);
  if (predicate) return `${predicate[1].toLowerCase()}${predicate[2]}?`;
  return methodName.replace(/(.)Bang$/, "$1!");
}

export interface Mash {
  [key: string]: Value;
}

export class Mash extends Hash<unknown, Value> {
  static readonly ALLOWED_SUFFIXES = ["?", "!", "=", "_"];

  declare static disableWarnings: KeyConflictWarning["disableWarnings"];
  declare static isDisableWarnings: KeyConflictWarning["isDisableWarnings"];
  declare static disabledWarnings: KeyConflictWarning["disabledWarnings"];

  /** @internal */
  private static readonly _instancePrototypes = new WeakMap<object, object>();

  /** @internal */
  private static _instancePrototype(prototype: object): object {
    let instancePrototype = this._instancePrototypes.get(prototype);
    if (!instancePrototype) {
      instancePrototype = new Proxy(Object.create(prototype) as object, {
        set(target, method, value, receiver: Mash) {
          if (
            typeof method === "symbol" ||
            (method !== "__proto__" && LOOKUP_SETTER.call(target, method)) ||
            Object.hasOwn(receiver, "constructor")
          ) {
            return Reflect.set(target, method, value, receiver);
          }
          receiver.methodMissing(`${method}=`, value);
          return true;
        },
      });
      this._instancePrototypes.set(prototype, instancePrototype);
    }
    return instancePrototype;
  }

  /** @internal */
  declare private static _memoizedClasses?: RbHash<string[], typeof Mash>;

  static {
    Object.setPrototypeOf(
      this.prototype,
      new Proxy(Object.create(Hash.prototype) as object, {
        get(target, method, receiver: Mash) {
          if (
            typeof method === "symbol" ||
            method in target ||
            Object.hasOwn(receiver, "constructor")
          ) {
            return Reflect.get(target, method, receiver);
          }
          if (receiver.isKey(method)) return receiver.methodMissing(method);
          if (PROTOCOL_PROBES.has(method) || KERNEL_METHODS.has(method)) return undefined;
          return receiver.methodMissing(_suffixedName(method));
        },
      }),
    );
  }

  toModule(mashMethodName = "settings"): Record<string, () => Mash> {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const mash = this;
    return {
      [mashMethodName]() {
        return mash;
      },
    };
  }

  override toString(): string {
    return Hash.prototype.inspect.call(this);
  }

  constructor(
    sourceHash: AnyHash | null = null,
    defaultValue: unknown = null,
    blk: DefaultProc<unknown, Value> | null = null,
  ) {
    super();
    Object.setPrototypeOf(this, Mash._instancePrototype(new.target.prototype));
    if (rtest(sourceHash)) this.deepUpdate(sourceHash);
    if (rtest(defaultValue)) this.setDefault(defaultValue);
    else if (blk) this.setDefaultProc(blk);
  }

  static quiet(...methodKeys: string[]): typeof Mash {
    if (!Object.hasOwn(this, "_memoizedClasses")) this._memoizedClasses = new RbHash();
    const memoizedClasses = this._memoizedClasses!;
    let klass = memoizedClasses.get(methodKeys);
    if (!klass) {
      klass = class extends this {};
      klass.disableWarnings(...methodKeys);
      memoizedClasses.set(methodKeys, klass);
    }
    return klass;
  }

  static get<T extends Mash>(
    this: MashClass<T>,
    sourceHash: AnyHash | null = null,
    defaultValue: unknown = null,
    blk: DefaultProc<unknown, Value> | null = null,
  ): T {
    return new this(sourceHash, defaultValue, blk);
  }

  regularReader(key: unknown): Value {
    return super.get(key) ?? null;
  }

  regularWriter(key: unknown, value: unknown): Value {
    super.set(key, value);
    return value;
  }

  customReader(key: unknown, blk?: (value: Value) => unknown): Value {
    if (this.defaultProc() && !this.isKey(key)) this.defaultProc()!.call(null, this, key);
    const value = this.regularReader(this.convertKey(key));
    if (blk) blk(value);
    return value;
  }

  customWriter(key: unknown, value: unknown, convert = true): Value {
    if (
      rbObjRespondTo(key, "toSym") &&
      this.isLogCollision(isSymbol(key) ? symbolToS(key) : (key as string))
    ) {
      this.logBuiltInMessage(key as string);
    }
    return this.regularWriter(this.convertKey(key), convert ? this.convertValue(value) : value);
  }

  override get(key: unknown, blk?: (value: Value) => unknown): Value {
    return Mash.prototype.customReader.call(this, key, blk);
  }

  override set(key: unknown, value: unknown): this {
    Mash.prototype.customWriter.call(this, key, value);
    return this;
  }

  initializingReader(key: unknown): Value {
    const ck = this.convertKey(key);
    if (!this.isKey(ck)) this.regularWriter(ck, new (this.constructor as MashClass<Mash>)());
    return this.regularReader(ck);
  }

  underbangReader(key: unknown): Value {
    const ck = this.convertKey(key);
    if (this.isKey(ck)) {
      return this.regularReader(ck);
    } else {
      return new (this.constructor as MashClass<Mash>)();
    }
  }

  override fetch(key: unknown, ...args: unknown[]): Value {
    return super.fetch(this.convertKey(key), ...args);
  }

  override delete(key: unknown, blk?: (key: unknown) => Value): Value {
    return super.delete(this.convertKey(key), blk) ?? null;
  }

  override valuesAt(...keys: unknown[]): Value[] {
    return super.valuesAt(...keys.map((key) => this.convertKey(key)));
  }

  override invert(): this {
    return new (this.constructor as MashClass<this>)(super.invert());
  }

  override reject(blk: (key: unknown, value: Value) => unknown): this {
    return new (this.constructor as MashClass<this>)(super.reject(blk));
  }

  override select(blk: (key: unknown, value: Value) => unknown): this {
    return new (this.constructor as MashClass<this>)(super.select(blk));
  }

  regularDup(): this {
    return rbObjDup(this);
  }

  dup(): this {
    const defaultValue = HASH_DEFAULT.call(this);
    const defaultProc = HASH_DEFAULT_PROC.call(this) as DefaultProc<unknown, Value> | undefined;
    return new (this.constructor as MashClass<this>)(this, defaultValue, defaultProc);
  }

  isRegularKey(key: unknown): boolean {
    return super.has(key);
  }

  override isKey(key: unknown): boolean {
    return super.has(this.convertKey(key));
  }

  /** @noRailsEquivalent PERMANENT */
  override has(key: unknown): boolean {
    return this.isKey(key);
  }

  override hasKey(key: unknown): boolean {
    return Mash.prototype.isKey.call(this, key);
  }

  override isInclude(key: unknown): boolean {
    return Mash.prototype.isKey.call(this, key);
  }

  override isMember(key: unknown): boolean {
    return Mash.prototype.isKey.call(this, key);
  }

  deepMerge(...otherHashes: (object | undefined)[]): this {
    return this.dup().deepUpdate(...otherHashes);
  }

  deepUpdate(...otherHashes: unknown[]): this {
    const blk = rbBlockGivenP(otherHashes.at(-1)) ? otherHashes.pop() : undefined;
    otherHashes.forEach((otherHash) => {
      this._deepUpdate(otherHash as AnyHash, blk as ConflictBlock | undefined);
    });
    return this;
  }

  override merge(...otherHashes: (object | undefined)[]): this {
    return Mash.prototype.deepMerge.call(this, ...otherHashes) as this;
  }

  deepMergeBang(...otherHashes: unknown[]): this {
    return Mash.prototype.deepUpdate.call(this, ...otherHashes) as this;
  }

  override update(...otherHashes: unknown[]): this {
    return Mash.prototype.deepUpdate.call(this, ...otherHashes) as this;
  }

  override mergeBang(...otherHashes: unknown[]): this {
    return Mash.prototype.update.call(this, ...otherHashes) as this;
  }

  /** @internal */
  private _deepUpdate(otherHash: AnyHash, blk?: ConflictBlock): void {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- otherHash may be a Hash, which eachPair dispatches on
    eachPair(otherHash as Record<string, unknown>, (k, v) => {
      const key = this.convertKey(k);
      if (
        (v instanceof Map || isPlainHash(v)) &&
        this.isKey(key) &&
        this.regularReader(key) instanceof Mash
      ) {
        this.customReader(key).deepUpdate(v, ...(blk ? [blk] : []));
      } else {
        let value = this.convertValue(v, true);
        if (blk && this.isKey(k)) value = this.convertValue(blk(key, this.get(k), value), true);
        this.customWriter(key, value, false);
      }
    });
  }

  assignProperty(name: string, value: unknown): Value {
    this.set(name, value);
    return value;
  }

  shallowMerge(otherHash: AnyHash): this {
    return this.dup().shallowUpdate(otherHash);
  }

  shallowUpdate(otherHash: AnyHash): this {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- otherHash may be a Hash, which eachPair dispatches on
    eachPair(otherHash as Record<string, unknown>, (k, v) => {
      this.regularWriter(this.convertKey(k), this.convertValue(v, true));
    });
    return this;
  }

  override replace(otherHash: AnyHash): this {
    const otherKeys = hashKeys<unknown>(otherHash);
    (this.keys() as unknown[])
      .filter((key) => !aryIncludes(otherKeys, key))
      .forEach((key) => this.delete(key));
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- otherHash may be a Hash, which eachPair dispatches on
    eachPair(otherHash as Record<string, unknown>, (key, value) => this.set(key, value));
    return this;
  }

  respondToMissing(methodName: string, ..._args: unknown[]): boolean {
    if (this.isKey(methodName)) return true;

    const suffix = this.methodSuffix(methodName);
    if (suffix) {
      return true;
    } else {
      return objRespondToMissing(this, methodName, false);
    }
  }

  isPrefixMethod(methodName: string): boolean {
    methodName = isSymbol(methodName) ? symbolToS(methodName) : methodName;
    return (
      Mash.ALLOWED_SUFFIXES.some((suffix) => methodName.endsWith(suffix)) &&
      this.isKey(methodName.slice(0, -1))
    );
  }

  methodMissing(methodName: string, ...args: unknown[]): Value {
    if (this.isKey(methodName)) {
      const blk = args.at(-1);
      return this.get(
        methodName,
        rbBlockGivenP(blk) ? (blk as (value: Value) => unknown) : undefined,
      );
    }

    const [name, suffix] = this.methodNameAndSuffix(methodName);
    switch (suffix) {
      case "=":
        return this.assignProperty(name, args[0]);
      case "?":
        return rtest(this.get(name));
      case "!":
        return this.initializingReader(name);
      case "_":
        return this.underbangReader(name);
      default:
        return this.get(methodName);
    }
  }

  isExtractableOptions(): boolean {
    return true;
  }

  reverseMerge(otherHash: AnyHash): this {
    return new (this.constructor as MashClass<this>)(otherHash).merge(this);
  }

  override dig(...keys: unknown[]): Value {
    const [key, ...rest] = keys.map((key) => this.convertKey(key));
    return super.dig(key, ...rest);
  }

  override transformValues(blk: (value: Value) => Value): this {
    return new (this.constructor as MashClass<this>)(super.transformValues(blk));
  }

  override compact(): this {
    return new (this.constructor as MashClass<this>)(super.compact());
  }

  override slice(...keys: unknown[]): this {
    const stringKeys = keys.map((key) => this.convertKey(key));
    return new (this.constructor as MashClass<this>)(super.slice(...stringKeys));
  }

  override transformKeys(blk: (key: unknown) => unknown): this {
    return new (this.constructor as MashClass<this>)(super.transformKeys(blk));
  }

  override except(...keys: unknown[]): this {
    const stringKeys = keys.map((key) => this.convertKey(key));
    return new (this.constructor as MashClass<this>)(super.except(...stringKeys));
  }

  /** @internal */
  protected methodNameAndSuffix(methodName: string): [string, string | null] {
    methodName = _suffixedName(isSymbol(methodName) ? symbolToS(methodName) : methodName);
    if (Mash.ALLOWED_SUFFIXES.some((suffix) => methodName.endsWith(suffix))) {
      return [methodName.slice(0, -1), methodName.at(-1)!];
    } else {
      return [methodName, null];
    }
  }

  /** @internal */
  protected methodSuffix(methodName: string): string | null {
    methodName = _suffixedName(isSymbol(methodName) ? symbolToS(methodName) : methodName);
    return Mash.ALLOWED_SUFFIXES.some((suffix) => methodName.endsWith(suffix))
      ? methodName.at(-1)!
      : null;
  }

  /** @internal */
  protected convertKey(key: unknown): unknown {
    if (isSymbol(key)) return symbolToS(key);

    return rbObjRespondTo(key, "toSym") ? rbObjAsString(key) : key;
  }

  /** @internal */
  protected convertValue(val: unknown, duping = false): Value {
    if (val instanceof this.constructor) {
      return (val as Mash).dup();
    } else if (val instanceof Hash) {
      if (!duping) return val;
      return val instanceof Mash ? val.dup() : rbObjDup(val);
    } else if (val instanceof Map || isPlainHash(val)) {
      if (duping) val = rbObjDup(val);
      return new (this.constructor as MashClass<Mash>)(val as AnyHash);
    } else if (globalThis.Array.isArray(val)) {
      const array = new Array(val.length);
      for (let index = 0; index < val.length; index++) array[index] = this.convertValue(val[index]);
      return array;
    } else {
      return val;
    }
  }

  /** @internal */
  private logBuiltInMessage(methodKey: string): void {
    methodKey = isSymbol(methodKey) ? symbolToS(methodKey) : methodKey;
    if ((this.constructor as typeof Mash).isDisableWarnings(methodKey)) return;

    const methodInformation = Utils.methodInformation(rbObjMethod(this, methodKey));

    Hashie.logger.warn(
      "You are setting a key that conflicts with a built-in method " +
        `${rbModToS(rbObjClass(this))}#${methodKey} ${methodInformation}. ` +
        "This can cause unexpected behavior when accessing the key as a " +
        "property. You can still access the key via the #[] method.",
    );
  }

  /** @internal */
  private isLogCollision(methodKey: string): boolean {
    if (typeof methodKey !== "string") return false;
    if (!rbObjRespondTo(this, methodKey)) return false;

    const [, suffix] = this.methodNameAndSuffix(methodKey);

    return (
      (!suffix || suffix === "=") &&
      !(this.constructor as typeof Mash).isDisableWarnings(methodKey) &&
      !(this.isRegularKey(stringToSym(methodKey)) || this.isRegularKey(methodKey))
    );
  }
}

type ConflictBlock = (key: unknown, oldValue: Value, newValue: Value) => Value;

extend(Mash, KeyConflictWarning);

declare module "./logger.js" {
  namespace Hashie {
    let Mash: typeof import("./mash.js").Mash;
  }
}

Hashie.Mash = Mash;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Mash, null, "Hashie::Mash"]]);

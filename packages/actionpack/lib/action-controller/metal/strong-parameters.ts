/** @internal */

import { Correctable, SpellChecker } from "@blazetrails/did-you-mean";
import { Time } from "@blazetrails/date";
import { UploadedFile as RackTestUploadedFile } from "@blazetrails/rack-test";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toH } from "@blazetrails/ruby-compat/array";
import { Enumerable, filterMap } from "@blazetrails/ruby-compat/enumerable";
import { type Enumerator, toEnum } from "@blazetrails/ruby-compat/enumerator";
import {
  block as rbBlock,
  Hash,
  type ConflictBlock,
  eachKey,
  eachPair,
  hashAset,
  hashDelete,
  keys as hashKeys,
  merge,
  rbBlockGivenP,
  transformValues,
} from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded, rbObjDup } from "@blazetrails/ruby-compat/include";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { IO } from "@blazetrails/ruby-compat/io";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import {
  rbFSend,
  rbInspect,
  rbModName,
  rbObjClass,
  rbObjClassname,
  rbObjRespondTo,
  rbSetClassPathString,
} from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { rbEql, rbEqq, rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { coderTag, type Psych } from "@blazetrails/ruby-compat/psych";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import {
  BigDecimal,
  DeepMergeable,
  type HashWithIndifferentAccess,
  Notifications,
  cattrAccessor,
  ToJsonWithActiveSupportEncoder,
  actsLike,
  asJson,
  deepDup,
  deepTransformKeys,
  deepTransformKeysBang,
  include,
  isBlank,
  toQuery,
  withIndifferentAccess,
  type Included,
} from "@blazetrails/activesupport";

import { UploadedFile } from "../../action-dispatch/http/upload.js";
import { ActionController } from "../../namespaces.js";

type OtherHash = Record<string, unknown> | HashWithIndifferentAccess;

export class ParameterMissing extends KeyError {
  readonly param: string;
  readonly keys: string[] | null;
  #corrections?: string[];

  constructor(param: string, keys: string[] | null = null) {
    super(`param is missing or the value is empty or invalid: ${param}`);
    this.param = param;
    this.keys = keys;
  }

  get corrections(): string[] {
    return (this.#corrections ||= new SpellChecker({ dictionary: this.keys! }).correct(
      String(this.param),
    ));
  }
}
include(ParameterMissing, Correctable);

export class ExpectedParameterMissing extends ParameterMissing {}

export class UnpermittedParameters extends IndexError {
  readonly params: string[];

  constructor(params: string[]) {
    const s = params.length > 1 ? "s" : "";
    super(`found unpermitted parameter${s}: ${params.map((e) => `:${e}`).join(", ")}`);
    this.params = params;
  }
}

export class UnfilteredParameters extends ArgumentError {
  constructor() {
    super("unable to convert unpermitted parameters to hash");
  }
}

export class InvalidParameterKey extends ArgumentError {}

type OnUnpermitted = "log" | "raise" | false | null;

/** @internal */
const PERMITTED_SCALAR_TYPES: ((value: unknown) => boolean)[] = [
  (value) => typeof value === "string",
  (value) => typeof value === "string",
  (value) => value === null || value === undefined,
  (value) =>
    typeof value === "number" ||
    typeof value === "bigint" ||
    value instanceof BigDecimal ||
    value instanceof Rational,
  (value) => value === true,
  (value) => value === false,
  (value) => actsLike.call(value, "date"),
  (value) => value instanceof Time || actsLike.call(value, "time"),
  (value) => value instanceof StringIO,
  (value) => value instanceof IO,
  (value) => value instanceof UploadedFile,
  (value) => value instanceof RackTestUploadedFile,
];

type ScalarOrHashFilter = string | Record<string, unknown>;
type PermitFilter = ScalarOrHashFilter | readonly PermitFilter[];

type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;

type ExpectedHashFilter = readonly [
  string | Record<string, unknown>,
  ...(string | Record<string, unknown>)[],
];
type ParamValue<V> =
  V extends Parameters<infer _S>
    ? V
    : V extends readonly (infer E)[]
      ? ParamValue<E>[]
      : V extends Record<string, unknown>
        ? Parameters<V>
        : V;

type ParamKey<T, K extends string> = K & (string extends K ? unknown : keyof T);

type ParamRead<T, K extends string> = string extends K ? unknown : ParamValue<T[K & keyof T]>;

type NestedPermitted<V, F> = V extends readonly (infer E)[]
  ? Parameters<PermittedShape<E, F>>[]
  : unknown extends V
    ? Parameters<PermittedShape<unknown, F>> | Parameters<PermittedShape<unknown, F>>[]
    : Parameters<PermittedShape<V, F>>;

type FilterShape<T, F> = F extends string
  ? { [K in F]: K extends keyof T ? T[K] : unknown }
  : F extends readonly (infer E)[]
    ? FilterShape<T, E>
    : F extends Record<string, unknown>
      ? {
          [K in keyof F & string]: F[K] extends readonly []
            ? K extends keyof T
              ? T[K] extends readonly unknown[]
                ? T[K]
                : unknown[]
              : unknown[]
            : NestedPermitted<K extends keyof T ? T[K] : unknown, F[K]>;
        }
      : unknown;

type UnionToIntersection<U> = (U extends unknown ? (u: U) => void : never) extends (
  u: infer I,
) => void
  ? I
  : never;

type PermittedShape<T, F, S = UnionToIntersection<FilterShape<T, F>>> = { [K in keyof S]: S[K] };

type ExpectedHash<K extends string> = true extends IsUnion<K> ? Parameters[] : Parameters;

export interface Parameters<T extends object = Record<string, unknown>> {
  /** @noRailsEquivalent PERMANENT */
  toJSON: Included<typeof ToJsonWithActiveSupportEncoder>["toJSON"];
  deepMerge(other: Parameters | Record<string, unknown>, block?: ConflictBlock<unknown>): this;
  deepMergeBang(other: Parameters | Record<string, unknown>, block?: ConflictBlock<unknown>): this;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Parameters<T extends object = Record<string, unknown>> {
  /** @internal */
  protected parameters: HashWithIndifferentAccess<unknown>;
  private _permitted: boolean;
  private loggingContext: Record<string, unknown>;
  private _convertedArrays?: Hash<unknown[], true>;

  static permitAllParameters = false;
  static actionOnUnpermittedParameters: OnUnpermitted = false;
  declare static alwaysPermittedParameters: string[];
  declare alwaysPermittedParameters: string[];

  static {
    cattrAccessor.call(this, "alwaysPermittedParameters", { default: ["controller", "action"] });
  }

  static hookIntoYamlLoading(): void {
    YAML.loadTags["!ruby/hash-with-ivars:ActionController::Parameters"] = rbModName(this)!;
    YAML.loadTags["!ruby/hash:ActionController::Parameters"] = rbModName(this)!;
  }

  constructor(
    parameters: Record<string, unknown> | Hash<string, unknown> = {},
    loggingContext: Record<string, unknown> = {},
  ) {
    eachKey(parameters, (key: unknown) => {
      if (!(typeof key === "string")) {
        throw new InvalidParameterKey(
          `all keys must be Strings or Symbols, got: ${rbObjClassname(key)}`,
        );
      }
    });

    this.parameters = withIndifferentAccess(parameters);
    this.loggingContext = loggingContext;
    this._permitted = Parameters.permitAllParameters;
  }

  static nestedAttribute(key: string, value: unknown): boolean {
    return (
      /^-?\d+$/.test(key) &&
      (value instanceof Hash || isPlainObject(value) || value instanceof Parameters)
    );
  }

  isPermitted(): boolean {
    return this._permitted;
  }

  permit<const F extends readonly PermitFilter[]>(...filters: F): Parameters<PermittedShape<T, F>> {
    return this.permitFilters([...filters], {
      onUnpermitted: Parameters.actionOnUnpermittedParameters,
      explicitArrays: false,
    });
  }

  permitBang(): this {
    this.eachPair(([_key, value]) => {
      const values = Array.isArray(value) ? value.flat() : [value];
      for (const v of values) {
        if (v instanceof Parameters) {
          v.permitBang();
        }
      }
    });
    this._permitted = true;
    return this;
  }

  require(key: string[]): unknown[];
  require<K extends string>(key: ParamKey<T, K>): ParamRead<T, K>;
  require(key: string | string[]): unknown {
    if (Array.isArray(key)) {
      return key.map((k) => this.require(k));
    }
    const value = this.get(key);
    if (value === false || (value !== null && value !== undefined && !isBlank(value))) {
      return value;
    }
    throw new ParameterMissing(key, [...this.parameters.keys()]);
  }

  declare required: Parameters["require"];

  expect<K extends string>(filter: Record<K, ExpectedHashFilter>): ExpectedHash<K>;
  expect(key: string): unknown;
  expect(...keys: [string, string, ...string[]]): unknown[];
  expect(keys: readonly [string]): unknown;
  expect(keys: readonly [string, string, ...string[]]): unknown[];
  expect(...filters: PermitFilter[]): unknown;
  expect(...filters: PermitFilter[]): unknown {
    const params = this.permitFilters(filters);
    const keys = (filters.flat(Infinity as 1) as ScalarOrHashFilter[]).flatMap((f) =>
      typeof f === "string" ? [f] : Object.keys(f),
    );
    const values = params.require(keys);
    return values.length === 1 ? values[0] : values;
  }

  expectBang<K extends string>(filter: Record<K, ExpectedHashFilter>): ExpectedHash<K>;
  expectBang(key: string): unknown;
  expectBang(...keys: [string, string, ...string[]]): unknown[];
  expectBang(keys: readonly [string]): unknown;
  expectBang(keys: readonly [string, string, ...string[]]): unknown[];
  expectBang(...filters: PermitFilter[]): unknown;
  expectBang(...filters: PermitFilter[]): unknown {
    try {
      return this.expect(...filters);
    } catch (e) {
      if (e instanceof ParameterMissing) {
        throw new ExpectedParameterMissing(e.param, e.keys);
      }
      throw e;
    }
  }

  get<K extends string>(key: ParamKey<T, K>): ParamRead<T, K>;
  get(key: string): unknown {
    return this._convertHashesToParameters(key, this.parameters.get(key));
  }

  set(key: string, value: unknown): void {
    this.parameters.set(key, value);
  }

  hasValue(value: unknown): boolean {
    return new Enumerable(this.eachValue()).isInclude(this.convertValueToParameters(value));
  }

  declare isValue: Parameters["hasValue"];

  include(key: string): boolean {
    return this.parameters.include(key);
  }

  declare hasKey: Parameters["include"];
  declare isKey: Parameters["include"];
  declare member: Parameters["include"];

  exclude(key: string): boolean {
    return !this.parameters.include(key);
  }

  get keys(): string[] {
    return [...this.parameters.keys()];
  }

  get values(): unknown[] {
    return [...toEnum(this, "eachValue")];
  }

  isEmpty(): boolean {
    return isEmpty(this.parameters);
  }

  except(...keys: string[]): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.except(...keys));
  }

  declare without: Parameters["except"];

  slice(...keys: string[]): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.slice(...keys));
  }

  sliceBang(...keys: string[]): this {
    this.parameters.sliceBang(...keys);
    return this;
  }

  extractBang(...keys: string[]): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.extractBang(...keys));
  }

  merge(otherHash: Parameters | Record<string, unknown>): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(
      this.parameters.merge(toH<OtherHash>(otherHash)),
    );
  }

  mergeBang(otherHash: Parameters | Record<string, unknown>, block?: ConflictBlock<unknown>): this {
    this.parameters.mergeBang(toH<OtherHash>(otherHash), ...(block ? [block] : []));
    return this;
  }

  /** @inventedArm isPlainObject — PERMANENT */
  isDeepMerge(otherHash: unknown): boolean {
    return (
      isPlainObject(otherHash) ||
      (typeof otherHash === "object" &&
        otherHash !== null &&
        isModuleIncluded(otherHash.constructor, DeepMergeable))
    );
  }

  reverseMerge(otherHash: Parameters | Record<string, unknown>): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(
      merge(toH<OtherHash>(otherHash), this.parameters),
    );
  }

  declare withDefaults: Parameters["reverseMerge"];

  reverseMergeBang(otherHash: Parameters | Record<string, unknown>): this {
    this.parameters.mergeBang(
      toH<OtherHash>(otherHash),
      (_key: string, left: unknown, _right: unknown) => left,
    );
    return this;
  }

  declare withDefaultsBang: Parameters["reverseMergeBang"];

  transformKeys(): Enumerator<string>;
  transformKeys(fn: (key: string) => string): Parameters;
  transformKeys(fn?: (key: string) => string): Parameters | Enumerator<string> {
    if (!fn) return toEnum(this, "transformKeys");
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.transformKeys(fn));
  }

  transformKeysBang(): Enumerator<string>;
  transformKeysBang(fn: (key: string) => string): this;
  transformKeysBang(fn?: (key: string) => string): this | Enumerator<string> {
    if (!fn) return toEnum(this, "transformKeysBang");
    this.parameters.transformKeysBang(fn);
    return this;
  }

  deepTransformKeys(fn: (key: string) => string): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(
      (this._deepTransformKeysInObject(this.parameters, fn) as Parameters).toUnsafeH(),
    );
  }

  deepTransformKeysBang(fn: (key: string) => string): this {
    this.parameters = (
      this._deepTransformKeysInObject(this.parameters, fn) as Parameters
    ).toUnsafeH();
    return this;
  }

  transformValues(): Enumerator<unknown>;
  transformValues(fn: (value: unknown) => unknown): Parameters;
  transformValues(fn?: (value: unknown) => unknown): Parameters | Enumerator<unknown> {
    if (!fn) return toEnum(this, "transformValues");
    return this.newInstanceWithInheritedPermittedStatus(
      this.parameters.transformValues((v) => fn(this.convertValueToParameters(v))),
    );
  }

  transformValuesBang(): Enumerator<unknown>;
  transformValuesBang(fn: (value: unknown) => unknown): this;
  transformValuesBang(fn?: (value: unknown) => unknown): this | Enumerator<unknown> {
    if (!fn) return toEnum(this, "transformValuesBang");
    this.parameters.transformValuesBang((v) => fn(this.convertValueToParameters(v)));
    return this;
  }

  select(fn: (key: string, value: unknown) => boolean): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.select(fn));
  }

  selectBang(fn: (key: string, value: unknown) => boolean): this {
    this.parameters.selectBang(fn);
    return this;
  }

  declare keepIf: Parameters["selectBang"];

  reject(fn: (key: string, value: unknown) => boolean): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(this.parameters.reject(fn));
  }

  rejectBang(fn: (key: string, value: unknown) => boolean): this {
    this.parameters.rejectBang(fn);
    return this;
  }

  declare deleteIf: Parameters["rejectBang"];

  compact(): Parameters {
    return this.newInstanceWithInheritedPermittedStatus(
      this.parameters.compact() as HashWithIndifferentAccess<unknown>,
    );
  }

  compactBang(): this | null {
    return this.parameters.compactBang() ? this : null;
  }

  compactBlank(): Parameters {
    return this.reject((_k, v) => isBlank(v));
  }

  compactBlankBang(): this {
    return this.rejectBang((_k, v) => isBlank(v));
  }

  valuesAt(...keys: string[]): unknown[] {
    return this.convertValueToParameters(this.parameters.valuesAt(...keys)) as unknown[];
  }

  eachPair(): Enumerator<[string, unknown]>;
  eachPair(block: (pair: [string, unknown]) => void): this;
  eachPair(block?: (pair: [string, unknown]) => void): this | Enumerator<[string, unknown]> {
    if (!block) return toEnum(this, "eachPair");
    eachPair(this.parameters, (key, value) => {
      block([key, this._convertHashesToParameters(key, value)]);
    });

    return this;
  }

  declare each: Parameters["eachPair"];

  eachValue(): Enumerator<unknown>;
  eachValue(block: (value: unknown) => void): this;
  eachValue(block?: (value: unknown) => void): this | Enumerator<unknown> {
    if (!block) return toEnum(this, "eachValue");
    eachPair(this.parameters, (key, value) => {
      block(this._convertHashesToParameters(key, value));
    });

    return this;
  }

  eachKey(): Enumerator<string>;
  eachKey(block: (key: string) => void): this;
  eachKey(block?: (key: string) => void): this | Enumerator<string> {
    if (!block) return toEnum(this, "eachKey");
    for (const key of this.parameters.keys()) {
      block(key);
    }
    return this;
  }

  fetch(key: string, ...args: unknown[]): unknown {
    const blockGiven = rbBlockGivenP(args[args.length - 1]) ? (args.pop() as () => unknown) : null;
    return this.convertValueToParameters(
      this.parameters.fetch(
        key,
        rbBlock(() => {
          if (blockGiven) {
            return blockGiven();
          } else {
            if (args.length > 0) return args[0];
            throw new ParameterMissing(key, [...this.parameters.keys()]);
          }
        }),
      ),
    );
  }

  dig(...keys: (string | number)[]): unknown {
    this._convertHashesToParameters(keys[0] as string, this.parameters.get(keys[0] as string));
    return this.parameters.dig(...(keys as [string, ...(string | number)[]]));
  }

  delete(key: string, block?: (key: string) => unknown): unknown {
    return this.convertValueToParameters(this.parameters.delete(key, block));
  }

  toH(block?: (key: string, value: unknown) => [string, unknown]): HashWithIndifferentAccess {
    if (this.isPermitted()) {
      return this._convertParametersToHashes(
        this.parameters,
        "toH",
        block,
      ) as HashWithIndifferentAccess;
    } else {
      throw new UnfilteredParameters();
    }
  }

  toHash(): Hash<string, unknown> | Record<string, unknown> {
    return this.toH().toHash();
  }

  asJson(options: Record<string, unknown> | null = null): Record<string, unknown> {
    return asJson(this.parameters, options) as Record<string, unknown>;
  }

  toUnsafeH(): HashWithIndifferentAccess {
    return this._convertParametersToHashes(
      this.parameters,
      "toUnsafeH",
    ) as HashWithIndifferentAccess;
  }

  declare toUnsafeHash: Parameters["toUnsafeH"];

  stringifyKeys(): Parameters<T> {
    return rbObjDup(this);
  }

  get convertedArrays(): Hash<unknown[], true> {
    this._convertedArrays ??= new Hash<unknown[], true>();
    return this._convertedArrays;
  }

  toQuery(args?: string): string {
    return toQuery(this.toH(), args);
  }

  declare toParam: Parameters["toQuery"];

  equals(other: unknown): boolean {
    if (rbObjRespondTo(other, "isPermitted")) {
      return (
        this.isPermitted() === (other as Parameters).isPermitted() &&
        rbEqual(this.parameters, (other as Parameters).parameters)
      );
    } else {
      return this === other;
    }
  }

  eql(other: unknown): boolean {
    return (
      rbObjClass(this) === rbObjClass(other) &&
      this.isPermitted() === (other as Parameters).isPermitted() &&
      rbEql(this.parameters, (other as Parameters).parameters)
    );
  }

  hash(): number {
    return rbHash([this.constructor, this.parameters, this._permitted]);
  }

  toString(): string {
    return rbInspect(this.parameters);
  }

  inspect(): string {
    return `#<${rbModName(rbObjClass(this))} ${rbInspect(this.parameters)} permitted: ${this._permitted}>`;
  }

  initWith(coder: Psych.Coder): void {
    switch (coder[coderTag]) {
      case "!ruby/hash:ActionController::Parameters":
        this.parameters = withIndifferentAccess({ ...coder });
        this._permitted = false;
        break;
      case "!ruby/hash-with-ivars:ActionController::Parameters":
        this.parameters = withIndifferentAccess(coder["elements"] as Hash<unknown, unknown>);
        this._permitted = (coder["ivars"] as Map<string, boolean>).get(":@permitted")!;
        break;
      case "!ruby/object:ActionController::Parameters":
        this.parameters = coder["parameters"] as HashWithIndifferentAccess<unknown>;
        this._permitted = coder["permitted"] as boolean;
        break;
    }
  }

  encodeWith(coder: Psych.Coder): void {
    coder["parameters"] = this.parameters;
    coder["permitted"] = this._permitted;
  }

  deepDup(): Parameters {
    const duplicate = new (this.constructor as typeof Parameters)(
      deepDup(this.parameters),
      this.loggingContext,
    );
    duplicate._permitted = this._permitted;
    return duplicate;
  }

  extractValue(
    key: string,
    { delimiter = "_" }: { delimiter?: string | RegExp } = {},
  ): string[] | null {
    const value = this.parameters.get(key);
    return value == null ? null : (rbFSend(value, "split", delimiter, -1) as string[]);
  }

  private _convertParametersToHashes(
    value: unknown,
    using: "toH" | "toUnsafeH",
    block?: (key: string, value: unknown) => [string, unknown],
  ): unknown {
    if (Array.isArray(value)) {
      return value.map((v) => this._convertParametersToHashes(v, using));
    } else if (value instanceof Hash) {
      const transformed = transformValues(value as Hash<string, unknown>, (v) =>
        this._convertParametersToHashes(v, using),
      );
      return withIndifferentAccess(block ? transformed.toH(block) : transformed);
    } else if (value instanceof Parameters) {
      return value[using]();
    } else {
      return value;
    }
  }

  private _convertHashesToParameters(key: string, value: unknown): unknown {
    const converted = this.convertValueToParameters(value);
    if (converted !== value) {
      this.parameters.set(key, converted);
    }
    return converted;
  }

  /** @internal */
  protected set permitted(value: boolean) {
    this._permitted = value;
  }

  /** @internal */
  isNestedAttributes(): boolean {
    return this.parameters.any(([k, v]) => Parameters.nestedAttribute(k, v));
  }

  /** @internal */
  eachNestedAttribute(fn: (value: unknown) => unknown): Parameters {
    const hash = new Parameters();
    this.each(([k, v]) => {
      if (Parameters.nestedAttribute(k, v)) hash.set(k, fn(v));
    });
    return hash;
  }

  /** @internal */
  permitFilters(
    filters: PermitFilter[],
    {
      onUnpermitted = null,
      explicitArrays = true,
    }: { onUnpermitted?: OnUnpermitted; explicitArrays?: boolean } = {},
  ): Parameters {
    const params = new Parameters();

    for (const filter of filters.flat(Infinity as 1) as ScalarOrHashFilter[]) {
      if (typeof filter === "string") {
        this.permittedScalarFilter(params, filter);
      } else if (typeof filter === "object" && filter !== null) {
        this.hashFilter(params, filter, { onUnpermitted, explicitArrays });
      }
    }

    this.unpermittedParametersBang(params, { onUnpermitted });

    return params.permitBang();
  }

  /** @internal */
  newInstanceWithInheritedPermittedStatus(
    hash: Record<string, unknown> | Hash<string, unknown>,
  ): Parameters {
    const newInstance = new (this.constructor as typeof Parameters)(hash, this.loggingContext);
    newInstance.permitted = this._permitted;
    return newInstance;
  }

  /** @internal */
  convertParametersToHashes(value: unknown, using: "toH" | "toUnsafeH"): unknown {
    return this._convertParametersToHashes(value, using);
  }

  /** @internal */
  convertHashesToParameters(key: string, value: unknown): unknown {
    return this._convertHashesToParameters(key, value);
  }

  /** @internal */
  convertValueToParameters(value: unknown): unknown {
    if (Array.isArray(value)) {
      if (this.convertedArrays.has(value)) return value;
      const converted = value.map((_) => this.convertValueToParameters(_));
      this.convertedArrays.set(rbObjDup(converted), true);
      return converted;
    } else if (value instanceof Hash || isPlainObject(value)) {
      return new (this.constructor as typeof Parameters)(
        value as Hash<string, unknown>,
        this.loggingContext,
      );
    } else {
      return value;
    }
  }

  /** @internal */
  _deepTransformKeysInObjectBang(object: unknown, block: (key: string) => string): unknown {
    if (object instanceof Hash || isPlainObject(object)) {
      for (const key of hashKeys<string>(object)) {
        const value = hashDelete(object, key);
        hashAset(object, block(key), this._deepTransformKeysInObjectBang(value, block));
      }
      return object;
    } else if (object instanceof Parameters) {
      if (object.isPermitted()) {
        return deepTransformKeysBang(object.toH(), block);
      } else {
        return deepTransformKeysBang(object.toUnsafeH(), block);
      }
    } else if (Array.isArray(object)) {
      object.forEach((e, i) => (object[i] = this._deepTransformKeysInObjectBang(e, block)));
      return object;
    } else {
      return object;
    }
  }

  /** @internal */
  isSpecifyNumericKeys(filter: unknown): boolean {
    if (filter && typeof filter === "object" && !Array.isArray(filter)) {
      return Object.keys(filter).some((k) => /^-?\d+$/.test(k));
    }
    return false;
  }

  /** @internal */
  isArrayFilter(filter: unknown): boolean {
    return Array.isArray(filter) && filter.length === 1 && Array.isArray(filter[0]);
  }

  /** @internal */
  eachArrayElement(object: unknown, filter: unknown, block: (el: Parameters) => unknown): unknown {
    if (Array.isArray(object)) {
      return filterMap(
        object.filter((el): el is Parameters => el instanceof Parameters),
        block,
      );
    } else if (object instanceof Parameters) {
      if (object.isNestedAttributes() && !this.isSpecifyNumericKeys(filter)) {
        return object.eachNestedAttribute(block as (v: unknown) => unknown);
      }
    }
    return undefined;
  }

  /** @internal */
  unpermittedParametersBang(
    params: Parameters,
    {
      onUnpermitted = Parameters.actionOnUnpermittedParameters,
    }: { onUnpermitted?: OnUnpermitted } = {},
  ): void {
    if (!onUnpermitted) return;
    const unpermittedKeys = this.unpermittedKeys(params);
    if (unpermittedKeys.length > 0) {
      switch (onUnpermitted) {
        case "log": {
          const name = "unpermitted_parameters.action_controller";
          Notifications.instrument(name, {
            keys: unpermittedKeys,
            context: this.loggingContext,
          });
          break;
        }
        case "raise":
          throw new UnpermittedParameters(unpermittedKeys);
      }
    }
  }

  /** @internal */
  unpermittedKeys(params: Parameters): string[] {
    return this.keys
      .filter((key) => !params.keys.includes(key))
      .filter((key) => !this.alwaysPermittedParameters.includes(key));
  }

  /** @internal */
  isPermittedScalar(value: unknown): boolean {
    return PERMITTED_SCALAR_TYPES.some((type) => type(value));
  }

  /** @internal */
  permittedScalarFilter(params: Parameters, permittedKey: string): void {
    if (this.hasKey(permittedKey) && this.isPermittedScalar(this.get(permittedKey))) {
      params.set(permittedKey, this.get(permittedKey));
    }

    this.eachKey((key) => {
      const match = /\(\d+[if]?\)$/.exec(key);
      if (!match) return;
      if (key.slice(0, match.index) !== permittedKey) return;

      if (this.isPermittedScalar(this.get(key))) params.set(key, this.get(key));
    });
  }

  /** @internal */
  isNonScalar(value: unknown): boolean {
    return Array.isArray(value) || value instanceof Parameters;
  }

  /** @internal */
  hashFilter(
    params: Parameters,
    filter: Record<string, unknown>,
    {
      onUnpermitted = Parameters.actionOnUnpermittedParameters,
      explicitArrays = false,
    }: { onUnpermitted?: OnUnpermitted; explicitArrays?: boolean } = {},
  ): void {
    this.slice(...Object.keys(filter)).each(([key, value]) => {
      if (value == null || value === false) return;
      if (!this.hasKey(key)) return;
      const result = this.permitValue(value, filter[key], {
        onUnpermitted,
        explicitArrays,
      });
      if (result != null) params.set(key, result);
    });
  }

  /** @internal */
  permitValue(
    value: unknown,
    filter: unknown,
    { onUnpermitted, explicitArrays }: { onUnpermitted: OnUnpermitted; explicitArrays: boolean },
  ): unknown {
    if (Array.isArray(filter) && filter.length === 0) {
      return this.permitArrayOfScalars(value);
    }
    if (
      filter !== null &&
      typeof filter === "object" &&
      !Array.isArray(filter) &&
      Object.keys(filter).length === 0
    ) {
      return this.permitHash(value, filter, {
        onUnpermitted,
        explicitArrays,
      });
    }
    if (this.isArrayFilter(filter)) {
      return this.permitArrayOfHashes(value, (filter as unknown[])[0], {
        onUnpermitted,
        explicitArrays,
      });
    }
    if (explicitArrays) {
      return this.permitHash(value, filter, { onUnpermitted, explicitArrays });
    }
    if (this.isNonScalar(value)) {
      return this.permitHashOrArray(value, filter, { onUnpermitted, explicitArrays });
    }
    return undefined;
  }

  /** @internal */
  permitArrayOfScalars(value: unknown): unknown {
    if (Array.isArray(value) && value.every((element) => this.isPermittedScalar(element)))
      return value;
    return undefined;
  }

  /** @internal */
  permitArrayOfHashes(
    value: unknown,
    filter: unknown,
    { onUnpermitted, explicitArrays }: { onUnpermitted: OnUnpermitted; explicitArrays: boolean },
  ): unknown {
    return this.eachArrayElement(value, filter, (el) =>
      el.permitFilters(
        (Array.isArray(filter) ? filter : [filter]) as (string | Record<string, unknown>)[],
        { onUnpermitted, explicitArrays },
      ),
    );
  }

  /** @internal */
  permitHash(
    value: unknown,
    filter: Record<string, unknown> | unknown,
    { onUnpermitted, explicitArrays }: { onUnpermitted: OnUnpermitted; explicitArrays: boolean },
  ): unknown {
    if (!(value instanceof Parameters)) return undefined;
    if (
      filter !== null &&
      typeof filter === "object" &&
      !Array.isArray(filter) &&
      Object.keys(filter).length === 0
    ) {
      return this.permitAnyInParameters(value);
    }
    return value.permitFilters(
      (Array.isArray(filter) ? filter : [filter]) as (string | Record<string, unknown>)[],
      { onUnpermitted, explicitArrays },
    );
  }

  /** @internal */
  permitHashOrArray(
    value: unknown,
    filter: unknown,
    { onUnpermitted, explicitArrays }: { onUnpermitted: OnUnpermitted; explicitArrays: boolean },
  ): unknown {
    const arr = this.permitArrayOfHashes(value, filter, { onUnpermitted, explicitArrays });
    if (arr != null) return arr;
    return this.permitHash(value, filter, { onUnpermitted, explicitArrays });
  }

  /** @internal */
  permitAnyInParameters(params: Parameters): Parameters {
    const sanitized = new Parameters();
    params.each(([key, value]) => {
      if (rbEqq((v: unknown) => this.isPermittedScalar(v), value)) {
        sanitized.set(key, value);
      } else if (Array.isArray(value)) {
        sanitized.set(key, this.permitAnyInArray(value));
      } else if (value instanceof Parameters) {
        sanitized.set(key, this.permitAnyInParameters(value));
      }
    });
    return sanitized;
  }

  /** @internal */
  permitAnyInArray(array: unknown[]): unknown[] {
    const sanitized: unknown[] = [];
    for (const element of array) {
      if (rbEqq((e: unknown) => this.isPermittedScalar(e), element)) sanitized.push(element);
      else if (Array.isArray(element)) sanitized.push(this.permitAnyInArray(element));
      else if (element instanceof Parameters) sanitized.push(this.permitAnyInParameters(element));
    }
    return sanitized;
  }

  private _deepTransformKeysInObject(object: unknown, block: (key: string) => string): unknown {
    if (object instanceof Hash || isPlainObject(object)) {
      const result = new (this.constructor as typeof Parameters)();
      eachPair(object as Hash<string, unknown>, (key, value) => {
        result.set(block(key), this._deepTransformKeysInObject(value, block));
      });
      return result;
    } else if (object instanceof Parameters) {
      if (object.isPermitted()) {
        return deepTransformKeys(object.toH(), block);
      } else {
        return deepTransformKeys(object.toUnsafeH(), block);
      }
    } else if (Array.isArray(object)) {
      return object.map((e) => this._deepTransformKeysInObject(e, block));
    } else {
      return object;
    }
  }

  /** @internal */
  protected initializeCopy(_source: this): void {
    this.parameters = this.parameters.dup();
  }
}

Parameters.prototype.hasKey = Parameters.prototype.include;
Parameters.prototype.isKey = Parameters.prototype.include;
Parameters.prototype.isValue = Parameters.prototype.hasValue;
Parameters.prototype.member = Parameters.prototype.include;
Parameters.prototype.toParam = Parameters.prototype.toQuery;
Parameters.prototype.toUnsafeHash = Parameters.prototype.toUnsafeH;
Parameters.prototype.each = Parameters.prototype.eachPair;
Parameters.prototype.required = Parameters.prototype.require;
Parameters.prototype.without = Parameters.prototype.except;
Parameters.prototype.keepIf = Parameters.prototype.selectBang;
Parameters.prototype.deleteIf = Parameters.prototype.rejectBang;
Parameters.prototype.withDefaults = Parameters.prototype.reverseMerge;
Parameters.prototype.withDefaultsBang = Parameters.prototype.reverseMergeBang;

include(Parameters, DeepMergeable);
include(Parameters, ToJsonWithActiveSupportEncoder);

/** @internal */
export interface StrongParametersHost {
  /** @internal */
  _params: Parameters | Record<string, unknown> | null;
  actionName: string;
  request: {
    parameters: Record<string, unknown>;
    filteredParameters(): Record<string, unknown>;
  };
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface StrongParameters extends StrongParametersHost {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class StrongParameters {
  get params(): Parameters {
    return (this._params ??= new Parameters(this.request.parameters, {
      controller: this.constructor.name,
      action: this.actionName,
      request: this.request,
      params: this.request.filteredParameters(),
    })) as Parameters;
  }

  set params(value: Parameters | Record<string, unknown>) {
    this._params = isPlainObject(value) ? new Parameters(value) : value;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  if (value instanceof Parameters) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

ActionController.Parameters = Parameters;
rbSetClassPathString(Parameters, ActionController, "Parameters");
Parameters.hookIntoYamlLoading();

ActionController.StrongParameters = StrongParameters;

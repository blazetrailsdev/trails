import type { Connections } from "./connections.js";
import type { Namespace } from "./namespace.js";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbFSend, rtest } from "@blazetrails/ruby-compat/object";
import { CallbacksProxy } from "./types/callbacks-proxy.js";
import { Counter } from "./types/counter.js";
import { Cycle } from "./types/cycle.js";
import { Enum, type EnumPredicates } from "./types/enum.js";
import { Flag } from "./types/flag.js";
import { Hash } from "./types/hash.js";
import { Limiter } from "./types/limiter.js";
import { List } from "./types/list.js";
import { OrderedSet } from "./types/ordered-set.js";
import { Proxy } from "./types/proxy.js";
import { Proxying } from "./types/proxying.js";
import { Scalar } from "./types/scalar.js";
import { Set } from "./types/set.js";
import { Slots } from "./types/slots.js";
import { UniqueList } from "./types/unique-list.js";

/** @noRailsEquivalent PERMANENT */
export interface TypeOptions {
  config?: string;
  afterChange?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface DefaultOptions extends TypeOptions {
  default?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface ExpiringOptions extends DefaultOptions {
  expiresIn?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface TypedOptions extends DefaultOptions {
  typed?: string;
}

export interface Types
  extends Pick<Connections, "configuredFor">, Pick<Namespace, "namespacedKey"> {}

export class Types {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly CallbacksProxy = CallbacksProxy;
  static readonly Counter = Counter;
  static readonly Cycle = Cycle;
  static readonly Enum = Enum;
  static readonly Flag = Flag;
  static readonly Hash = Hash;
  static readonly Limiter = Limiter;
  static readonly List = List;
  static readonly OrderedSet = OrderedSet;
  static readonly Proxy = Proxy;
  static readonly Proxying = Proxying;
  static readonly Scalar = Scalar;
  static readonly Set = Set;
  static readonly Slots = Slots;
  static readonly UniqueList = UniqueList;

  proxy(key: string, { config = "shared", afterChange = null }: TypeOptions = {}): Promise<Proxy> {
    return this.typeFrom(Proxy, config, key, { afterChange });
  }

  scalar(
    key: string,
    {
      typed = "string",
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions & { typed?: string } = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, { afterChange, typed, default: default_, expiresIn });
  }

  string(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "string",
      default: default_,
      expiresIn,
    });
  }

  integer(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "integer",
      default: default_,
      expiresIn,
    });
  }

  decimal(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "decimal",
      default: default_,
      expiresIn,
    });
  }

  float(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "float",
      default: default_,
      expiresIn,
    });
  }

  boolean(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "boolean",
      default: default_,
      expiresIn,
    });
  }

  datetime(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "datetime",
      default: default_,
      expiresIn,
    });
  }

  json(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Scalar> {
    return this.typeFrom(Scalar, config, key, {
      afterChange,
      typed: "json",
      default: default_,
      expiresIn,
    });
  }

  counter(
    key: string,
    {
      expiresIn = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
    }: ExpiringOptions = {},
  ): Promise<Counter> {
    return this.typeFrom(Counter, config, key, { afterChange, default: default_, expiresIn });
  }

  cycle(
    key: string,
    {
      values,
      expiresIn = null,
      config = "shared",
      afterChange = null,
    }: TypeOptions & { values: unknown[]; expiresIn?: unknown },
  ): Promise<Cycle> {
    return this.typeFrom(Cycle, config, key, { afterChange, values, expiresIn });
  }

  flag(
    key: string,
    {
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: ExpiringOptions = {},
  ): Promise<Flag> {
    return this.typeFrom(Flag, config, key, { afterChange, default: default_, expiresIn });
  }

  enum<const V extends string | number>(
    key: string,
    {
      values,
      default: default_,
      config = "shared",
      afterChange = null,
    }: TypeOptions & { values: readonly V[]; default: unknown },
  ): Promise<Enum & EnumPredicates<V>> {
    return this.typeFrom(Enum, config, key, { afterChange, values, default: default_ });
  }

  hash(
    key: string,
    {
      typed = "string",
      default: default_ = null,
      config = "shared",
      afterChange = null,
    }: TypedOptions = {},
  ): Promise<Hash> {
    return this.typeFrom(Hash, config, key, { afterChange, default: default_, typed });
  }

  list(
    key: string,
    {
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: TypedOptions = {},
  ): Promise<List> {
    return this.typeFrom(List, config, key, { afterChange, default: default_, typed });
  }

  uniqueList(
    key: string,
    {
      default: default_ = null,
      typed = "string",
      limit = null,
      config = "shared",
      afterChange = null,
    }: TypedOptions & { limit?: number | null } = {},
  ): Promise<UniqueList> {
    return this.typeFrom(UniqueList, config, key, { afterChange, default: default_, typed, limit });
  }

  set(
    key: string,
    {
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: TypedOptions = {},
  ): Promise<Set> {
    return this.typeFrom(Set, config, key, { afterChange, default: default_, typed });
  }

  orderedSet(
    key: string,
    {
      default: default_ = null,
      typed = "string",
      limit = null,
      config = "shared",
      afterChange = null,
    }: TypedOptions & { limit?: number | null } = {},
  ): Promise<OrderedSet> {
    return this.typeFrom(OrderedSet, config, key, { afterChange, default: default_, typed, limit });
  }

  slot(key: string, { config = "shared", afterChange = null }: TypeOptions = {}): Promise<Slots> {
    return this.typeFrom(Slots, config, key, { afterChange, available: 1 });
  }

  slots(
    key: string,
    { available, config = "shared", afterChange = null }: TypeOptions & { available: number },
  ): Promise<Slots> {
    return this.typeFrom(Slots, config, key, { afterChange, available });
  }

  limiter(
    key: string,
    {
      limit,
      expiresIn = null,
      config = "shared",
      afterChange = null,
    }: TypeOptions & { limit: number; expiresIn?: unknown },
  ): Promise<Limiter> {
    return this.typeFrom(Limiter, config, key, { afterChange, expiresIn, limit });
  }

  /** @internal */
  async typeFrom<T extends Proxy | Proxying>(
    typeKlass: { prototype: T },
    config: string,
    key: string,
    { afterChange = null, ...options }: { afterChange?: unknown } & Record<string, unknown> = {},
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<any> {
    const type = (await rbFSend(
      typeKlass,
      "new",
      await this.configuredFor(config),
      this.namespacedKey(key),
      options,
    )) as T;
    return rtest(afterChange) ? new CallbacksProxy(type, afterChange) : type;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Types, null, "Kredis::Types"]]);

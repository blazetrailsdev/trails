import {
  camelize,
  Concern,
  extend,
  tableize,
  Tryable,
  upcaseFirst,
} from "@blazetrails/activesupport";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  rbFSend,
  rbModName,
  rbObjClass,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Kredis } from "./namespaces.js";
import type { ExpiringOptions, TypedOptions, TypeOptions } from "./types.js";
import { CallbacksProxy } from "./types/callbacks-proxy.js";
import type { Flag } from "./types/flag.js";
import type { Proxying } from "./types/proxying.js";

/** @noRailsEquivalent PERMANENT */
export interface KeyOption {
  key?: unknown;
}

interface ClassHost {
  prototype: object;
  kredisConnectionWith(
    method: string,
    name: string,
    key: unknown,
    options: Record<string, unknown>,
  ): void;
}

interface Host {
  kredisKeyEvaluated(key: unknown): unknown;
  kredisKeyForAttribute(name: string): string;
  extractKredisId(): unknown;
  enrichAfterChangeWithRecordAccess(
    type: Proxying,
    originalAfterChange: unknown,
  ): CallbacksProxy | null;
  kredisDefaultEvaluated(default_: unknown): unknown;
}

export const ClassMethods = {
  kredisProxy(
    this: ClassHost,
    name: string,
    { key = null, config = "shared", afterChange = null }: KeyOption & TypeOptions = {},
  ): void {
    this.kredisConnectionWith("kredisProxy", name, key, { config, afterChange });
  },

  kredisString(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisString", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisInteger(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisInteger", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisDecimal(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisDecimal", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisDatetime(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisDatetime", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisFlag(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisFlag", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });

    rbModDefineMethod(this, `is${upcaseFirst(name)}`, async function (this: object) {
      return ((await rbFSend(this, name)) as Flag).isMarked();
    });
  },

  kredisFloat(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisFloat", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisEnum(
    this: ClassHost,
    name: string,
    {
      key = null,
      values,
      default: default_,
      config = "shared",
      afterChange = null,
    }: KeyOption & TypeOptions & { values: readonly unknown[]; default: unknown },
  ): void {
    this.kredisConnectionWith("kredisEnum", name, key, {
      values,
      default: default_,
      config,
      afterChange,
    });
  },

  kredisJson(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisJson", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisList(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: KeyOption & TypedOptions = {},
  ): void {
    this.kredisConnectionWith("kredisList", name, key, {
      default: default_,
      typed,
      config,
      afterChange,
    });
  },

  kredisUniqueList(
    this: ClassHost,
    name: string,
    {
      limit = null,
      key = null,
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: KeyOption & TypedOptions & { limit?: number | null } = {},
  ): void {
    this.kredisConnectionWith("kredisUniqueList", name, key, {
      default: default_,
      limit,
      typed,
      config,
      afterChange,
    });
  },

  kredisSet(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: KeyOption & TypedOptions = {},
  ): void {
    this.kredisConnectionWith("kredisSet", name, key, {
      default: default_,
      typed,
      config,
      afterChange,
    });
  },

  kredisOrderedSet(
    this: ClassHost,
    name: string,
    {
      limit = null,
      default: default_ = null,
      key = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: KeyOption & TypedOptions & { limit?: number | null } = {},
  ): void {
    this.kredisConnectionWith("kredisOrderedSet", name, key, {
      default: default_,
      limit,
      typed,
      config,
      afterChange,
    });
  },

  kredisSlot(
    this: ClassHost,
    name: string,
    { key = null, config = "shared", afterChange = null }: KeyOption & TypeOptions = {},
  ): void {
    this.kredisConnectionWith("kredisSlot", name, key, { config, afterChange });
  },

  kredisSlots(
    this: ClassHost,
    name: string,
    {
      available,
      key = null,
      config = "shared",
      afterChange = null,
    }: KeyOption & TypeOptions & { available: number },
  ): void {
    this.kredisConnectionWith("kredisSlots", name, key, { available, config, afterChange });
  },

  kredisCounter(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisCounter", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisLimiter(
    this: ClassHost,
    name: string,
    {
      limit,
      key = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & TypeOptions & { limit: number; expiresIn?: unknown },
  ): void {
    this.kredisConnectionWith("kredisLimiter", name, key, {
      limit,
      config,
      afterChange,
      expiresIn,
    });
  },

  kredisHash(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      typed = "string",
      config = "shared",
      afterChange = null,
    }: KeyOption & TypedOptions = {},
  ): void {
    this.kredisConnectionWith("kredisHash", name, key, {
      default: default_,
      typed,
      config,
      afterChange,
    });
  },

  kredisBoolean(
    this: ClassHost,
    name: string,
    {
      key = null,
      default: default_ = null,
      config = "shared",
      afterChange = null,
      expiresIn = null,
    }: KeyOption & ExpiringOptions = {},
  ): void {
    this.kredisConnectionWith("kredisBoolean", name, key, {
      default: default_,
      config,
      afterChange,
      expiresIn,
    });
  },

  /** @internal */
  kredisConnectionWith(
    this: ClassHost,
    method: string,
    name: string,
    key: unknown,
    options: Record<string, unknown>,
  ): void {
    const ivarSymbol = `@${name}_${method}`;
    const type = camelize(method.replace("kredis", ""), false);
    const afterChange = options.afterChange;
    delete options.afterChange;

    rbModDefineMethod(this, name, async function (this: Host) {
      if (rbObjIvarDefined(this, ivarSymbol)) {
        return rbObjIvarGet(this, ivarSymbol);
      } else {
        const pending = (async () => {
          if (rtest(options.default)) {
            options.default = await this.kredisDefaultEvaluated(options.default);
          }
          const evaluated = { ...options };
          const keyEvaluated = await this.kredisKeyEvaluated(key);
          const newType = (await rbFSend(
            Kredis,
            type,
            rtest(keyEvaluated) ? keyEvaluated : this.kredisKeyForAttribute(name),
            evaluated,
          )) as Proxying;
          return rtest(afterChange)
            ? this.enrichAfterChangeWithRecordAccess(newType, afterChange)
            : newType;
        })();
        rbObjIvarSet(this, ivarSymbol, pending);
        try {
          return rbObjIvarSet(this, ivarSymbol, await pending);
        } catch (error) {
          rbObjRemoveInstanceVariable(this, ivarSymbol);
          throw error;
        }
      }
    });
  },
};

export const Attributes = {
  ClassMethods,

  /** @internal */
  kredisKeyEvaluated(this: object, key: unknown): unknown {
    if (isSymbol(key)) return rbFSend(this, symbolToS(key));
    else if (typeof key === "string") return key;
    else if (typeof key === "function") return rbProcCall(key, this);
    return null;
  },

  /** @internal */
  kredisKeyForAttribute(this: Host, name: string): string {
    return `${tableize(rbModName(rbObjClass(this))!).replaceAll("/", ":")}:${this.extractKredisId()}:${name}`;
  },

  /** @internal */
  extractKredisId(this: object): unknown {
    const id = Tryable.try(this, "id");
    if (id != null && id !== false) return id;
    throw new NotImplementedError(
      "kredis needs a unique id, either implement an id method or pass a custom key.",
    );
  },

  /** @internal */
  enrichAfterChangeWithRecordAccess(
    this: object,
    type: Proxying,
    originalAfterChange: unknown,
  ): CallbacksProxy | null {
    if (typeof originalAfterChange === "function")
      return new CallbacksProxy(type, () => rbProcCall(originalAfterChange, this));
    else if (isSymbol(originalAfterChange))
      return new CallbacksProxy(type, () => rbFSend(this, symbolToS(originalAfterChange)));
    return null;
  },

  /** @internal */
  kredisDefaultEvaluated(this: object, default_: unknown): unknown {
    if (typeof default_ === "function") return () => rbProcCall(default_, this);
    else if (isSymbol(default_)) return rbFSend(this, symbolToS(default_));
    else return default_;
  },
};

extend(Attributes, Concern);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Attributes, null, "Kredis::Attributes"],
  [() => ClassMethods, null, "Kredis::Attributes::ClassMethods"],
]);

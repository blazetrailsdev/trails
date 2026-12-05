import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import {
  rbFSend,
  rbModMethodDefined,
  rbModName,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { Callbacks } from "./callbacks.js";
import { classAttribute } from "./class-attribute.js";
import { CodeGenerator } from "./code-generator.js";
import { Delegation } from "./delegation.js";
import { with as with_ } from "./core-ext/object/with.js";
import {
  include,
  reopenable,
  rbObjDup,
  type Extended,
  type Included,
} from "@blazetrails/ruby-compat/include";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import type { TestHelper } from "./current-attributes/test-helper.js";

const __FILE__ = import.meta.url;
const __LINE__ = 0;

type AttributeValue = unknown;
type DefaultValue<T> = T | (() => T);

interface AttributeDefinition<T = AttributeValue> {
  default?: DefaultValue<T>;
}

type ResetCallback = (this: CurrentAttributes) => void;

const INVALID_ATTRIBUTE_NAMES = [
  "set",
  "reset",
  "resets",
  "instance",
  "beforeReset",
  "afterReset",
  "resetAll",
  "clearAll",
];

const NOT_SET: unknown = Object.freeze({});

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ActiveSupport::Callbacks` (`current_attributes.rb:93`); the class/interface merge is how a mixin surfaces on the type side. */
export interface CurrentAttributes extends Included<typeof Callbacks> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class CurrentAttributes {
  declare static TestHelper: typeof TestHelper;
  declare static defaults: Record<string, AttributeValue>;
  declare static isDefaults: boolean;

  declare static defineCallbacks: Extended<typeof Callbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof Callbacks.ClassMethods>["setCallback"];

  static {
    include(this, Callbacks);
    this.defineCallbacks("reset");
    classAttribute.call(this, "defaults", { instanceWriter: false, default: Object.freeze({}) });
  }

  attributes: Record<string, AttributeValue>;

  constructor() {
    this.attributes = this.resolveDefaults();
  }

  static attribute(...names: string[]): void;
  static attribute(...names: [...string[], AttributeDefinition]): void;
  /**
   * @missingRailsCall generate — PERMANENT
   * @missingRailsName generatedAttributeMethods — PERMANENT
   */
  static attribute(...args: unknown[]): void {
    const ctor = this as CurrentAttributesClass;
    const lastArg = args[args.length - 1];
    const hasOptions = typeof lastArg === "object" && lastArg !== null && !Array.isArray(lastArg);
    const options: AttributeDefinition = hasOptions ? lastArg : {};
    const names = (hasOptions ? args.slice(0, -1) : args) as string[];
    const defaultValue: unknown = "default" in options ? options.default : NOT_SET;

    const invalidAttributeNames = names.filter((name) => INVALID_ATTRIBUTE_NAMES.includes(name));
    if (invalidAttributeNames.length > 0) {
      throw new ArgumentError(`Restricted attribute names: ${invalidAttributeNames.join(", ")}`);
    }

    for (const name of names) {
      Object.defineProperty(ctor, name, {
        configurable: true,
        get(this: typeof CurrentAttributes) {
          return Reflect.get(this.instance(), name);
        },
        set(this: typeof CurrentAttributes, value: unknown) {
          Reflect.set(this.instance(), name, value);
        },
      });
    }

    CodeGenerator.batch(generatedAttributeMethods.call(ctor), __FILE__, __LINE__, (owner) => {
      for (const name of names) {
        owner.defineCachedMethod(name, { namespace: "current_attributes" }, (batch) => {
          batch.push((mod) =>
            Object.defineProperty(mod, name, {
              get(this: CurrentAttributes) {
                return hashAref(this.attributes, name);
              },
              set(this: CurrentAttributes, value: unknown) {
                this.attributes[name] = value;
              },
              configurable: true,
            }),
          );
        });
      }
    });

    ctor.defaults = {
      ...ctor.defaults,
      ...Object.fromEntries(names.map((name) => [name, defaultValue])),
    };
  }

  static instance<T extends typeof CurrentAttributes>(this: T): InstanceType<T> {
    const key = (this as typeof CurrentAttributes).currentInstancesKey();
    const instances = (this as typeof CurrentAttributes).currentInstances();
    let instance = instances.get(key);
    if (instance === undefined) {
      instance = new this();
      instances.set(key, instance);
    }
    return instance as InstanceType<T>;
  }

  static beforeReset<T extends typeof CurrentAttributes>(
    this: T,
    ...methods: (string | ((this: InstanceType<T>) => void))[]
  ): unknown[] {
    return this.setCallback("reset", "before", ...(methods as ResetCallback[]));
  }

  static resets<T extends typeof CurrentAttributes>(
    this: T,
    ...methods: (string | ((this: InstanceType<T>) => void))[]
  ): unknown[] {
    return this.setCallback("reset", "after", ...(methods as ResetCallback[]));
  }

  static afterReset<T extends typeof CurrentAttributes>(
    this: T,
    ...methods: (string | ((this: InstanceType<T>) => void))[]
  ): void {
    this.resets(...methods);
  }

  static reset(): void {
    this.instance().reset();
  }

  static set<R>(attributes: Record<string, AttributeValue>, block: () => R): R {
    return this.instance().set(attributes, block);
  }

  /** @missingRailsCall each_value — PERMANENT */
  static resetAll(): void {
    for (const instance of this.currentInstances().values()) instance.reset();
  }

  static clearAll(): void {
    this.resetAll();
    this.currentInstances().clear();
  }

  /** @internal */
  private static currentInstances(): Map<string, CurrentAttributes> {
    return (
      IsolatedExecutionState.get<Map<string, CurrentAttributes>>(CURRENT_ATTRIBUTES_INSTANCES) ??
      IsolatedExecutionState.set(CURRENT_ATTRIBUTES_INSTANCES, new Map<string, CurrentAttributes>())
    );
  }

  /** @internal */
  private static currentInstancesKey(): string {
    if (!Object.hasOwn(this, "_currentInstancesKey")) {
      const name = rbModName(this);
      if (name == null) throw new NoMethodError("undefined method 'to_sym' for nil");
      (this as CurrentAttributesClass)._currentInstancesKey = name;
    }
    return (this as CurrentAttributesClass)._currentInstancesKey!;
  }

  /** @internal */
  private static methodMissing(name: string, ...args: unknown[]): unknown {
    return rbFSend(this.instance(), name, ...args);
  }

  /** @internal */
  private static respondToMissing(name: string, _includePrivate: boolean): boolean {
    return rbObjRespondTo(this.instance(), name);
  }

  /** @internal */
  protected static methodAdded(name: string): void {
    if (name === "initialize") return;

    if (!rbModMethodDefined(this, name)) return;

    for (
      let klass: object | null = this;
      klass && klass !== Function.prototype;
      klass = Object.getPrototypeOf(klass)
    ) {
      if (Object.hasOwn(klass, name)) return;
    }

    Delegation.generate(this, [name], { to: "instance", as: this, nilable: false });
  }

  static {
    methodMissingPrototype(
      { prototype: this as unknown as { methodMissing(m: string, ...args: unknown[]): unknown } },
      { delegate: (klass) => (klass as unknown as typeof CurrentAttributes).instance() },
    );
  }

  set<R>(attributes: Record<string, AttributeValue>, block: () => R): R {
    return with_(this, attributes, () => block());
  }

  reset(): void {
    this.runCallbacks("reset", () => {
      this.attributes = this.resolveDefaults();
    });
  }

  /** @internal */
  private resolveDefaults(): Record<string, AttributeValue> {
    const ctor = this.constructor as CurrentAttributesClass;
    const result: Record<string, AttributeValue> = {};
    for (const [key, value] of Object.entries(ctor.defaults)) {
      if (value !== NOT_SET) {
        result[key] = typeof value === "function" ? (value as () => unknown)() : rbObjDup(value);
      }
    }
    return result;
  }
}

const CURRENT_ATTRIBUTES_INSTANCES = "current_attributes_instances";

type CurrentAttributesClass = typeof CurrentAttributes & {
  defaults: Record<string, AttributeValue>;
  _generatedAttributeMethods?: Record<string, unknown>;
  _currentInstancesKey?: string;
};

/** @internal */
function generatedAttributeMethods(this: CurrentAttributesClass): Record<string, unknown> {
  if (!Object.hasOwn(this, "_generatedAttributeMethods")) {
    const mod: Record<string, unknown> = Object.defineProperty({}, reopenable, { value: true });
    include(this, mod);
    this._generatedAttributeMethods = mod;
  }
  return this._generatedAttributeMethods!;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CurrentAttributes, null, "ActiveSupport::CurrentAttributes"]]);

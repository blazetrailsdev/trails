import "../constants.configuration.generated.js";
import { onLoad } from "@blazetrails/activesupport";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { basicObjRespondTo } from "@blazetrails/ruby-compat/object";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import type { Application } from "../application.js";
import { Generators, MiddlewareStackProxy } from "../configuration.js";

export type ConfigurationBlock = (this: unknown, ...args: unknown[]) => unknown;

function hasWriter(target: object, name: string): boolean {
  for (let proto = Object.getPrototypeOf(target); proto; proto = Object.getPrototypeOf(proto)) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (descriptor) return descriptor.set !== undefined;
  }
  return false;
}

export class Configuration {
  /** @internal */
  private static readonly _eagerLoadNamespaces: unknown[] = [];
  /** @internal */
  private static readonly _watchableFiles: string[] = [];
  /** @internal */
  private static readonly _watchableDirs: Record<string, string[]> = {};
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  static readonly _toPrepareBlocks: ConfigurationBlock[] = [];
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  static readonly _options: Record<string, unknown> = {};

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  static _appMiddleware?: MiddlewareStackProxy;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  static _appGenerators?: Generators;

  constructor() {
    return new Proxy(this, {
      get(target, name, receiver) {
        if (typeof name === "symbol" || name in target) return Reflect.get(target, name, receiver);
        if (PROTOCOL_PROBES.has(name)) return undefined;
        return target.methodMissing(name);
      },
      set(target, name, value, receiver) {
        if (typeof name === "symbol" || Object.hasOwn(target, name) || hasWriter(target, name)) {
          return Reflect.set(target, name, value, receiver);
        }
        target.methodMissing(`${name}=`, value);
        return true;
      },
      has(target, name) {
        return Reflect.has(target, name) || Object.hasOwn(Configuration._options, name);
      },
    });
  }

  static get eagerLoadNamespaces(): unknown[] {
    return Configuration._eagerLoadNamespaces;
  }

  get eagerLoadNamespaces(): unknown[] {
    return Configuration._eagerLoadNamespaces;
  }
  get watchableFiles(): string[] {
    return Configuration._watchableFiles;
  }
  get watchableDirs(): Record<string, string[]> {
    return Configuration._watchableDirs;
  }
  get toPrepareBlocks(): ConfigurationBlock[] {
    return Configuration._toPrepareBlocks;
  }

  toPrepare(block?: ConfigurationBlock): void {
    if (block) Configuration._toPrepareBlocks.push(block);
  }

  beforeConfiguration(block: ConfigurationBlock): ReturnType<typeof onLoad> {
    return onLoad("before_configuration", { yield: true }, block);
  }

  beforeEagerLoad(block: ConfigurationBlock): ReturnType<typeof onLoad> {
    return onLoad("before_eager_load", { yield: true }, block);
  }

  beforeInitialize(block: (this: unknown, app: Application) => unknown): ReturnType<typeof onLoad> {
    return onLoad("before_initialize", { yield: true }, block);
  }

  afterInitialize(block: (this: unknown, app: Application) => unknown): ReturnType<typeof onLoad> {
    return onLoad("after_initialize", { yield: true }, block);
  }

  afterRoutesLoaded(block: ConfigurationBlock): ReturnType<typeof onLoad> {
    return onLoad("after_routes_loaded", { yield: true }, block);
  }

  appMiddleware(): MiddlewareStackProxy {
    return (Configuration._appMiddleware ??= new MiddlewareStackProxy());
  }
  appGenerators(block?: (g: Generators) => void): Generators {
    Configuration._appGenerators ??= new Generators();
    if (block) block(Configuration._appGenerators);
    return Configuration._appGenerators;
  }

  get(key: string): unknown {
    return this.methodMissing(key);
  }

  set(key: string, value: unknown): void {
    this.methodMissing(`${key}=`, value);
  }

  isRespondTo(name: string, includePrivate = false): boolean {
    return basicObjRespondTo(this, name) || Object.hasOwn(Configuration._options, name);
  }

  /** @internal */
  private isActualMethod(key: string): boolean {
    return !Object.hasOwn(Configuration._options, key) && this.isRespondTo(key);
  }

  methodMissing(name: string, ...args: unknown[]): unknown {
    if (name.endsWith("=")) {
      const key = name.slice(0, -1);
      if (this.isActualMethod(key)) {
        throw new NoMethodError(`Cannot assign to \`${key}\`, it is a configuration method`);
      }
      return (Configuration._options[key] = args[0]);
    } else if (Object.hasOwn(Configuration._options, name)) {
      return Configuration._options[name];
    } else {
      throw new NoMethodError(
        `undefined method '${name}' for an instance of ${this.constructor.name}`,
      );
    }
  }
}

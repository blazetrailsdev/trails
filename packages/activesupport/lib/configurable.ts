import { extend, included, rbClearMethodCache } from "@blazetrails/ruby-compat/include";
import { type Block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { NameError } from "./core-ext/name-error.js";
import { InheritableOptions } from "./ordered-options.js";

export class Configuration extends InheritableOptions {
  compileMethodsBang(): void {
    const klass = Object.getPrototypeOf(this).constructor as typeof Configuration;
    klass.compileMethodsBang(this.keys());
  }

  /** @missingRailsCall class_eval — PERMANENT */
  static compileMethodsBang(keys: string[]): void {
    for (const key of keys.filter((m) => !rbModMethodDefined(this, m))) {
      Object.defineProperty(this.prototype, key, {
        get(this: Configuration): unknown {
          return this._get(key);
        },
        configurable: true,
      });
      rbClearMethodCache();
    }
  }
}

export namespace Configurable {
  export interface ConfigAccessorOptions {
    instanceReader?: boolean;
    instanceWriter?: boolean;
    instanceAccessor?: boolean;
    default?: unknown;
  }

  export namespace ClassMethods {
    export function config(this: any): Configuration {
      if (!Object.hasOwn(this, "_config")) {
        const superclass = Object.getPrototypeOf(this);
        if (superclass != null && typeof superclass.config === "function") {
          this._config = superclass.config().inheritableCopy();
        } else {
          this._config = new (class extends Configuration {})();
        }
      }
      return this._config;
    }

    export function configure(this: any, block: (config: Configuration) => void): void {
      block(config.call(this));
    }

    /**
     * @internal
     * @missingRailsCall class_eval — PERMANENT
     */
    export function configAccessor(
      this: any,
      ...namesAndOptions: (string | ConfigAccessorOptions | Block<unknown>)[]
    ): void {
      const block = rbBlockGivenP(namesAndOptions[namesAndOptions.length - 1])
        ? (namesAndOptions.pop() as () => unknown)
        : null;
      const last = namesAndOptions[namesAndOptions.length - 1];
      const options: ConfigAccessorOptions =
        typeof last === "object" && last !== null
          ? (namesAndOptions.pop() as ConfigAccessorOptions)
          : {};
      const names = namesAndOptions as string[];
      const instanceReader = options.instanceReader !== false;
      const instanceWriter = options.instanceWriter !== false;
      const instanceAccessor = options.instanceAccessor !== false;

      for (const name of names) {
        if (!/^[_A-Za-z]\w*$/.test(name)) throw new NameError("invalid config attribute name");

        const reader = function (this: any): unknown {
          return this.config().get(name);
        };
        const writer = function (this: any, value: unknown): void {
          this.config().set(name, value);
        };

        Object.defineProperty(this, name, { get: reader, set: writer, configurable: true });

        if (instanceAccessor) {
          if (instanceReader) {
            Object.defineProperty(this.prototype, name, {
              ...Object.getOwnPropertyDescriptor(this.prototype, name),
              get: reader,
              configurable: true,
            });
            rbClearMethodCache();
          }
          if (instanceWriter) {
            Object.defineProperty(this.prototype, name, {
              ...Object.getOwnPropertyDescriptor(this.prototype, name),
              set: writer,
              configurable: true,
            });
            rbClearMethodCache();
          }
        }

        this[name] = block !== null ? block() : options.default;
      }
    }
  }

  export function config(this: any): Configuration {
    if (!Object.hasOwn(this, "_config")) {
      this._config = this.constructor.config().inheritableCopy();
    }
    return this._config;
  }
}

Object.defineProperty(Configurable, included, {
  value(base: object): void {
    extend(base, Configurable.ClassMethods);
  },
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Configurable, null, "ActiveSupport::Configurable"],
  [() => Configurable, "ClassMethods", "ActiveSupport::Configurable::ClassMethods"],
  [() => Configuration, null, "ActiveSupport::Configurable::Configuration"],
]);

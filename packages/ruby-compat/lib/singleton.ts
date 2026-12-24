import { extend, included, rbModAppendFeatures } from "./include.js";
import { NoMethodError } from "./no-method-error.js";
import { rbModName } from "./object.js";

/**
 * `Singleton::SingletonClassMethods` (`vendor/ruby/v3.3.11/lib/singleton.rb:110-131`),
 * and the `private_class_method :new` of `Singleton.included` (`:159`).
 * `inherited`'s `Singleton.__init__(sub_klass)` is the own-property memo guard
 * of docs/porting/class-model.md § "`inherited` is deferred to own-property memo guards".
 */
const SingletonClassMethods = {
  new(this: object): never {
    throw new NoMethodError(
      `private method \`new' called for class ${rbModName(this)}`,
      "new",
      [],
      false,
      {
        receiver: this,
      },
    );
  },

  instance(this: (new () => unknown) & { _singletonInstance?: unknown }): unknown {
    if (Object.hasOwn(this, "_singletonInstance")) return this._singletonInstance;
    return (this._singletonInstance = new this());
  },

  _load(this: { instance(): unknown }, _str: string): unknown {
    return this.instance();
  },
};

/**
 * `Singleton` (`vendor/ruby/v3.3.11/lib/singleton.rb:94-171`).
 *
 * @noRailsEquivalent PERMANENT
 */
export const Singleton = {
  /** @noRailsEquivalent PERMANENT */
  clone(this: object): never {
    throw new TypeError(`can't clone instance of singleton ${rbModName(this.constructor)}`);
  },

  /** @noRailsEquivalent PERMANENT */
  dup(this: object): never {
    throw new TypeError(`can't dup instance of singleton ${rbModName(this.constructor)}`);
  },

  /** @noRailsEquivalent PERMANENT */
  _dump(_depth = -1): string {
    return "";
  },
};

Object.defineProperties(Singleton, {
  appendFeatures: {
    value(mod: object): void {
      if (typeof mod !== "function") {
        throw new TypeError(`Inclusion of the OO-Singleton module in module ${rbModName(mod)}`);
      }
      rbModAppendFeatures(mod, Singleton);
    },
  },
  [included]: {
    value(klass: object): void {
      extend(klass, SingletonClassMethods);
    },
  },
});

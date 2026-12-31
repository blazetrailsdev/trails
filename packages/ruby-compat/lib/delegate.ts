import { ArgumentError } from "./argument-error.js";
import { rbDefineAllocFunc } from "./include.js";
import { methodMissingPrototype } from "./method-missing-proxy.js";
import { NotImplementedError } from "./not-implemented-error.js";
import {
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjIvarSet,
  rbFSend,
  rbInspect,
  rbObjRespondTo,
} from "./object.js";
import { NoMethodError } from "./no-method-error.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- TS2545: a mixin base's constructor rest parameter must be typed `any[]`.
type MixinBase = new (...args: any[]) => object;

type Delegating<T extends MixinBase> = new (obj: unknown) => InstanceType<T> & {
  __getobj__(): InstanceType<T>;
  __setobj__(obj: unknown): void;
};

/**
 * `DelegateClass(superclass)` (`vendor/ruby/v3.3.11/lib/delegate.rb:394-443`) — builds a
 * class that forwards to a wrapped object, the way
 * `ActiveRecord::Type::Serialized < DelegateClass(ActiveModel::Type::Value)`
 * (`activerecord/lib/active_record/type/serialized.rb:5`) asks for.
 *
 * Ruby builds it from two halves and both are here. `define_method(method,
 * Delegator.delegating_block(method))` (`delegate.rb:413-418`) generates one
 * forwarding member per public and protected instance method of `superclass`,
 * so a name `superclass` declares reaches `__getobj__` rather than running
 * `superclass`'s own body against the wrapper; and the class inherits
 * `Delegator#method_missing` (`delegate.rb:82-93`), which forwards any other
 * name the delegate answers.
 *
 * Ruby's class extends `Delegator` and gets the superclass's API only through
 * those generated members (`delegate.rb:395`). This one extends `delegator`, a
 * no-op constructor whose `prototype` is `superclass.prototype` and whose own
 * prototype is `superclass`, because TypeScript has no structural stand-in for
 * Ruby's duck typing: callers narrow with `instanceof`, so a delegator that is
 * not an instance of what it delegates to is not usable as one. The generated
 * members sit on the class's own prototype, directly above
 * `superclass.prototype`, which is the ancestor position — and therefore the
 * precedence — they hold in Ruby.
 *
 * Extending does not construct `superclass`: Ruby's class is
 * `Class.new(Delegator)` and `Delegator#initialize` only stores the delegate
 * (`:75-77,394-411`). The class therefore extends a constructor that does
 * nothing but shares `superclass.prototype` (and inherits its statics), so
 * `super()` runs no `superclass` constructor while `instanceof superclass`
 * still holds.
 *
 * Ruby reads `superclass.public_instance_methods` and
 * `protected_instance_methods` (`delegate.rb:397-400`), whose `all` default is
 * true, so both sets include what `superclass` INHERITS. The JS walk therefore
 * climbs the prototype chain, not just `superclass.prototype`, and the first
 * definition it meets wins — the same nearest-ancestor lookup Ruby's method
 * resolution performs.
 *
 * It stops at `Object.prototype` because `ignores` (`:396`) subtracts
 * `Delegator.public_api`, which is every `::Object` public method
 * (`:242-245`); what is left of that list is `to_s` / `inspect`, and its
 * `=~`, `!~` and `===` have no JS spelling. Ruby undefines `to_s` on
 * `Delegator` (`:47-49`) so it reaches the delegate through `method_missing`;
 * `Object.prototype.toString` is always found first here, so `toString`
 * forwards explicitly. Ruby takes public and protected
 * but never private, and a `_`-prefixed name is how trails spells private —
 * the same reading `methodMissingPrototype` takes of `respond_to?`. A TS
 * `protected` member carries no prefix and is an ordinary prototype property,
 * so it is walked and forwarded, as Ruby's protected set is.
 *
 * A Ruby `attr_accessor` is two methods, `foo` and `foo=`, so both land in
 * `public_instance_methods` and both get a forwarder. A JS accessor carries
 * both halves in ONE descriptor, so a descriptor with a `set` gets a
 * forwarding setter beside its getter — dropping it would drop the `foo=`
 * forwarder Ruby generates. A data property that is not a function — an
 * Array's `length` — is Ruby's `length` method, so it forwards as an accessor,
 * and a symbol-keyed method (`Symbol.iterator`, Ruby's `each`) forwards too.
 * A symbol-keyed data property is skipped: `Symbol.unscopables` and
 * ruby-compat's own brands (the include records) are not Ruby methods, and a
 * forwarding accessor would read `__getobj__` off the prototype and break
 * `include()` on a subclass.
 *
 * `block` is Ruby's `&block`, `module_eval`'d on the generated class
 * (`:394,442`); `call` supplies the class as `this`, which is the `self`
 * `module_eval` binds. The five `define_singleton_method` reflection overrides
 * that union the superclass's method lists into the generated class's
 * (`:421-440`) need no port: they list INSTANCE methods, and an instance
 * member lookup on this class walks its prototype chain through
 * `superclass.prototype`, so JS reflection already reaches those members.
 * Static members resolve separately, through the constructor chain
 * `klass -> delegator -> superclass` that `Object.setPrototypeOf` links.
 *
 * The generated constructor is `Delegator#initialize(obj)`
 * (`vendor/ruby/v3.3.11/lib/delegate.rb:75-77`), so a subclass with no
 * `initialize` of its own is built with the object to delegate to.
 *
 * `@delegate_dc_obj` (`delegate.rb:405`) is a plain `delegateDcObj` property
 * (see docs/porting/visibility.md, "Method visibility is compile-time only").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function DelegateClass<T extends MixinBase>(
  superclass: T,
  block?: (this: Delegating<T>) => void,
): Delegating<T> {
  const delegator = function () {} as unknown as new () => object;
  Object.setPrototypeOf(delegator, superclass);
  delegator.prototype = superclass.prototype;
  const klass = class extends delegator {
    declare delegateDcObj: unknown;
    declare methodMissing: (m: string, ...args: unknown[]) => unknown;

    constructor(obj: unknown) {
      super();
      this.__setobj__(obj);
    }

    __getobj__(block?: () => unknown): unknown {
      if (!Object.hasOwn(this, "delegateDcObj")) {
        if (block) return block();
        throw new ArgumentError("not delegated");
      }
      return this.delegateDcObj;
    }

    __setobj__(obj: unknown): void {
      if ((this as unknown) === obj) throw new ArgumentError("cannot delegate to self");
      this.delegateDcObj = obj;
    }

    toString(): string {
      return String(this.__getobj__());
    }

    inspect(): string {
      return rbInspect(this.__getobj__());
    }

    get then(): undefined {
      return undefined;
    }
  };

  Object.defineProperty(klass.prototype, "marshalDump", {
    configurable: true,
    writable: true,
    value: Delegator.prototype.marshalDump,
  });
  Object.defineProperty(klass.prototype, "marshalLoad", {
    configurable: true,
    writable: true,
    value: Delegator.prototype.marshalLoad,
  });

  Object.defineProperty(klass.prototype, Symbol.for("@blazetrails/ruby-compat:delegateClass"), {
    value: true,
  });

  Object.defineProperty(klass.prototype, "methodMissing", {
    configurable: true,
    writable: true,
    value: Delegator.prototype.methodMissing,
  });
  Object.defineProperty(klass.prototype, "respondToMissing", {
    configurable: true,
    writable: true,
    value: Delegator.prototype.respondToMissing,
  });

  methodMissingPrototype(klass, { delegate: (self) => self.__getobj__(() => undefined) });
  rbDefineAllocFunc(klass, (klass) => Object.create(klass.prototype) as InstanceType<typeof klass>);

  const ignores = new Set(["constructor", "toString", "inspect"]);
  for (
    let proto: object | null = superclass.prototype as object;
    proto !== null && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto) as object | null
  ) {
    for (const method of Reflect.ownKeys(proto)) {
      if (typeof method === "string" && (ignores.has(method) || method.startsWith("_"))) continue;
      if (Object.hasOwn(klass.prototype, method)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(proto, method)!;
      if (descriptor.get || descriptor.set) {
        Object.defineProperty(klass.prototype, method, {
          configurable: true,
          ...(descriptor.get && {
            get(this: InstanceType<typeof klass>): unknown {
              return (this.__getobj__() as Record<string | symbol, unknown>)[method];
            },
          }),
          ...(descriptor.set && {
            set(this: InstanceType<typeof klass>, value: unknown): void {
              (this.__getobj__() as Record<string | symbol, unknown>)[method] = value;
            },
          }),
        });
      } else if (typeof descriptor.value !== "function") {
        if (typeof method === "symbol") continue;
        Object.defineProperty(klass.prototype, method, {
          configurable: true,
          get(this: InstanceType<typeof klass>): unknown {
            return (this.__getobj__() as Record<string | symbol, unknown>)[method];
          },
          ...(descriptor.writable && {
            set(this: InstanceType<typeof klass>, value: unknown): void {
              (this.__getobj__() as Record<string | symbol, unknown>)[method] = value;
            },
          }),
        });
      } else {
        Object.defineProperty(klass.prototype, method, {
          configurable: true,
          writable: true,
          value(this: InstanceType<typeof klass>, ...args: unknown[]): unknown {
            const target = this.__getobj__() as Record<
              string | symbol,
              (...a: unknown[]) => unknown
            >;
            return target[method](...args);
          },
        });
      }
    }
  }

  if (superclass.prototype instanceof Error && !("cause" in superclass.prototype)) {
    Object.defineProperty(klass.prototype, "cause", {
      configurable: true,
      get(this: InstanceType<typeof klass>): unknown {
        return (this.__getobj__() as Error).cause;
      },
    });
  }

  block?.call(klass as unknown as Delegating<T>);

  return klass as unknown as Delegating<T>;
}

/**
 * `Delegator` (`vendor/ruby/v3.3.11/lib/delegate.rb:39-246`) — the abstract
 * class whose `method_missing` (`:82-93`) forwards every name the delegate
 * answers, and whose `respond_to_missing?` (`:99-108`) answers for them. The
 * first is `methodMissingPrototype`'s trap above `Delegator.prototype`, read
 * through `__getobj__` on every access.
 *
 * Nothing of the delegate is on its ancestor chain (`class Delegator <
 * BasicObject`, `:39`): `is_a?(delegate.class)` is false, `respond_to?` true.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Delegator {
  /** @noRailsEquivalent PERMANENT */
  constructor(obj: unknown) {
    this.__setobj__(obj);
  }

  /**
   * `Delegator#method_missing` (`vendor/ruby/v3.3.11/lib/delegate.rb:82-93`).
   *
   * @noRailsEquivalent PERMANENT
   */
  methodMissing(m: string, ...args: unknown[]): unknown {
    let r = true;
    const target = this.__getobj__(() => {
      r = false;
    });
    if (r && rbObjRespondTo(target, m)) {
      return rbFSend(target, m, ...args);
    }
    throw new NoMethodError(
      `undefined method '${m}' for an instance of ${this.constructor.name}`,
      m,
      args,
      false,
      { receiver: this },
    );
  }

  /**
   * `Delegator#respond_to_missing?` (`vendor/ruby/v3.3.11/lib/delegate.rb:99-108`).
   *
   * @noRailsEquivalent PERMANENT
   */
  respondToMissing(m: string): boolean {
    let r = true;
    const target = this.__getobj__(() => {
      r = false;
    });
    return r && rbObjRespondTo(target, m);
  }

  /**
   * `Kernel#then`, which `include kernel` (`vendor/ruby/v3.3.11/lib/delegate.rb:42-56`)
   * keeps on `Delegator` itself, so it never reaches the delegate: a delegator
   * over a thenable is not one, and `await` answers the delegator.
   *
   * @noRailsEquivalent PERMANENT
   */
  get then(): undefined {
    return undefined;
  }

  /** `Delegator#__getobj__` (`vendor/ruby/v3.3.11/lib/delegate.rb:190-192`). */
  // eslint-disable-next-line unused-imports/no-unused-vars -- Ruby's implicit block, which the overrides yield to.
  __getobj__(block?: () => unknown): unknown {
    throw new NotImplementedError("need to define `__getobj__'");
  }

  /** `Delegator#__setobj__` (`vendor/ruby/v3.3.11/lib/delegate.rb:198-200`). */
  // eslint-disable-next-line unused-imports/no-unused-vars -- the abstract method names the parameter its overrides take.
  __setobj__(obj: unknown): void {
    throw new NotImplementedError("need to define `__setobj__'");
  }

  /**
   * `to_s`, undefined on `Delegator` (`vendor/ruby/v3.3.11/lib/delegate.rb:47-49`) so
   * it reaches the delegate through `method_missing`; `Object.prototype.toString`
   * is always found first here, so it forwards explicitly, as `DelegateClass` does.
   *
   * @noRailsEquivalent PERMANENT
   */
  toString(): string {
    return String(this.__getobj__());
  }

  /** @noRailsEquivalent PERMANENT */
  inspect(): string {
    return rbInspect(this.__getobj__());
  }

  /**
   * `Delegator#marshal_dump` (`vendor/ruby/v3.3.11/lib/delegate.rb:203-210`).
   *
   * @noRailsEquivalent PERMANENT
   */
  marshalDump(): unknown[] {
    const ivars = rbObjInstanceVariables(this).filter((v) => !/^@delegate_/.test(v));
    return [":__v2__", ivars, ivars.map((v) => rbObjIvarGet(this, v)), this.__getobj__()];
  }

  /**
   * `Delegator#marshal_load` (`vendor/ruby/v3.3.11/lib/delegate.rb:215-223`).
   *
   * @noRailsEquivalent PERMANENT
   */
  marshalLoad(data: unknown): void {
    const [version, vars, values, obj] = (Array.isArray(data) ? data : [data]) as [
      unknown,
      string[],
      unknown[],
      unknown,
    ];
    if (version === ":__v2__") {
      vars.forEach((v, i) => rbObjIvarSet(this, v, values[i]));
      this.__setobj__(obj);
    } else {
      this.__setobj__(data);
    }
  }
}

/**
 * `SimpleDelegator` (`vendor/ruby/v3.3.11/lib/delegate.rb:318-343`), whose
 * `@delegate_sd_obj` is a plain property as `DelegateClass`'s `delegateDcObj` is.
 *
 * @noRailsEquivalent PERMANENT
 */
export class SimpleDelegator extends Delegator {
  /** @noRailsEquivalent PERMANENT */
  declare delegateSdObj: unknown;

  /** `SimpleDelegator#__getobj__` (`vendor/ruby/v3.3.11/lib/delegate.rb:320-326`). */
  override __getobj__(block?: () => unknown): unknown {
    if (!Object.hasOwn(this, "delegateSdObj")) {
      if (block) return block();
      throw new ArgumentError("not delegated");
    }
    return this.delegateSdObj;
  }

  /** `SimpleDelegator#__setobj__` (`vendor/ruby/v3.3.11/lib/delegate.rb:340-343`). */
  override __setobj__(obj: unknown): void {
    if ((this as unknown) === obj) throw new ArgumentError("cannot delegate to self");
    this.delegateSdObj = obj;
  }
}

methodMissingPrototype(Delegator, { delegate: (self) => self.__getobj__(() => undefined) });

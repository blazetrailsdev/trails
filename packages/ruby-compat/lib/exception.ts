import { rbClassPath, classpaths, TopLevel } from "./classpath.js";
import { hiddenIvarGet, hiddenIvarsCopy, hiddenIvarSet, initCopyHook } from "./ivar-table.js";

/**
 * Ruby's core `Exception` (`vendor/ruby/v3.3.11/error.c:3294` `rb_eException`) — the
 * root every raisable class descends from. A class declared `< Exception`
 * rather than `< StandardError` escapes a bare `rescue => e`, which rescues
 * `StandardError` only.
 *
 * A trails error class that extends `Error` directly is read as a
 * `StandardError`; only a subclass of this one is outside it.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Exception`, which Rails inherits
 * rather than defines.
 */
export class Exception extends Error {
  /**
   * `exc_init` (`vendor/ruby/v3.3.11/error.c:1402-1408`) seats the `mesg` and `bt`
   * ivars. `Error`'s constructor seats an own `message` instead, which would
   * shadow `exc_message`'s getter, so it is moved to `mesg`. SpiderMonkey also
   * seats own `fileName`, `lineNumber` and `columnNumber` on every `Error`,
   * which would shadow a Ruby exception's methods of those names
   * (`ActionView::Template::Error#line_number`), so they are removed.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(...args: ConstructorParameters<typeof Error>) {
    super(...args);
    let mesg: unknown = null;
    if (Object.hasOwn(this, "message")) {
      mesg = Reflect.get(this, "message", this);
      delete (this as { message?: string }).message;
    }
    delete (this as { fileName?: unknown }).fileName;
    delete (this as { lineNumber?: unknown }).lineNumber;
    delete (this as { columnNumber?: unknown }).columnNumber;
    hiddenIvarSet(this, "mesg", mesg);
    hiddenIvarSet(this, "bt", null);
  }
}

export interface Exception {
  /** @noRailsEquivalent PERMANENT */
  detailedMessage(opt?: { highlight?: boolean | null } | null): string;
  /** @noRailsEquivalent PERMANENT */
  toS(): string;
  /** @noRailsEquivalent PERMANENT */
  toString(): string;
}

const declaredNames = new WeakMap<object, unknown>();

/**
 * `rb_class_name` (`vendor/ruby/v3.3.11/variable.c:483`) of the exception's
 * class, which Ruby reads off the constant path. A JS `Error` reads `name`
 * for its stack header, so it is answered from the same path, then from a
 * name the class itself seated on its prototype, then its JS name. An
 * ancestor's name is never read: Ruby names the receiver's own class.
 *
 * @noRailsEquivalent PERMANENT
 */
Object.defineProperty(Exception.prototype, "name", {
  configurable: true,
  get(this: Exception) {
    const klass = this.constructor;
    return rbClassPath(klass) ?? declaredNames.get(klass) ?? (klass.name || "Exception");
  },
  set(this: Exception, value: unknown) {
    if (Object.hasOwn(this, "constructor")) declaredNames.set(this.constructor, value);
    else Object.defineProperty(this, "name", { value, writable: true, configurable: true });
  },
});

/**
 * `exc_to_s` (`vendor/ruby/v3.3.11/error.c:1463`): the message, or the class
 * name when there is none. Ruby's `mesg` ivar is the slot the constructor
 * moves `Error`'s own `message` into, seated only when given a message. `rb_String` is
 * `String`, not ruby-compat's `rbObjAsString`: `object.ts` reaches classes that
 * extend `Exception`, so importing it here leaves `Exception` uninitialized
 * when this module is loaded first. Ruby's `to_s` is `toString` here, as
 * everywhere in trails, so it replaces JS's `"Name: message"` form.
 *
 * @noRailsEquivalent PERMANENT
 */
Exception.prototype.toString = function (this: Exception): string {
  const mesg = hiddenIvarGet(this, "mesg");

  if (mesg == null) {
    const klass = this.constructor;
    return rbClassPath(klass) ?? (klass.name || "");
  }
  return String(mesg);
};

/** @noRailsEquivalent PERMANENT */
Exception.prototype.toS = function (this: Exception): string {
  return this.toString();
};

/**
 * `exc_message` (`vendor/ruby/v3.3.11/error.c:3303`) is `rb_funcallv(exc, idTo_s, 0, 0)`.
 *
 * @noRailsEquivalent PERMANENT
 */
Object.defineProperty(Exception.prototype, "message", {
  configurable: true,
  get(this: Exception) {
    return this.toString();
  },
  set(this: Exception, value: unknown) {
    hiddenIvarSet(this, "mesg", value);
  },
});

let _objClone = <T>(obj: T): T => {
  const clone = Object.create(
    Object.getPrototypeOf(obj) as object,
    Object.getOwnPropertyDescriptors(obj as object),
  ) as T & object;
  hiddenIvarsCopy(clone, obj as object);
  initCopyHook(clone, "initializeClone", obj);
  return clone;
};

/**
 * Seats `rb_obj_clone` (`vendor/ruby/v3.3.11/object.c:478`), which
 * {@link excException} calls. `include.ts` defines it on top of this module, so
 * this module cannot import it. Until `include.ts` loads, no object can have an
 * allocator or be extended, and the plain copy above is the same clone.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excSeatObjClone(objClone: <T>(obj: T) => T): void {
  _objClone = objClone;
}

/**
 * `exc_exception` (`vendor/ruby/v3.3.11/error.c:1442-1454`), what `raise exc, string`
 * sends: a clone of `self` whose `mesg` is `string`, which a `message` the class
 * itself defines still overrides. A JS engine may answer
 * `stack` only on the object it built, so the clone holds its own copy, headed
 * by the new message.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excException<E extends Error>(self: E, string: string): E {
  const exc = _objClone(self);
  if (exc instanceof Exception) hiddenIvarSet(exc, "mesg", string);
  else Reflect.set(exc, "message", string);
  const { stack } = self;
  if (stack !== undefined) {
    const frames = stack.indexOf("\n    at ");
    Object.defineProperty(exc, "stack", {
      value: frames === -1 ? stack : `${exc.name}: ${exc.message}${stack.slice(frames)}`,
      writable: true,
      configurable: true,
    });
  }
  return exc;
}

/**
 * The `exception` call in `rb_make_exception` (`vendor/ruby/v3.3.11/eval.c:833`),
 * which `raise` and `Thread#raise` share: what `exc`'s own `exception` method
 * answers, else `exc`, or its {@link excException} clone for a message.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excFuncallException(exc: Error, message: string | null = null): unknown {
  const { exception } = exc as { exception?: unknown };
  if (typeof exception === "function") {
    return message === null ? exception.call(exc) : exception.call(exc, message);
  }
  return message === null ? exc : excException(exc, message);
}

/**
 * `exc_setup_message` and `exc_setup_cause`
 * (`vendor/ruby/v3.3.11/eval.c:506`, `:480`), the cause half of `raise`: an
 * exception raised with no `cause:` takes `$!` as its cause unless its cause
 * is already defined or it is `$!` itself, and a `$!` whose own cause is not
 * defined has it settled as `nil`. JS has no `$!`, so the exception being
 * rescued is passed as `errinfo`; a defined cause is an own `cause` property.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excSetupMessage<T>(mesg: T, errinfo: unknown): T {
  if (mesg === null || typeof mesg !== "object" || Object.hasOwn(mesg, "cause")) return mesg;
  if (errinfo != null && errinfo !== mesg) {
    (mesg as { cause?: unknown }).cause = errinfo;
    if (typeof errinfo === "object" && !Object.hasOwn(errinfo, "cause")) {
      (errinfo as { cause?: unknown }).cause = null;
    }
  }
  return mesg;
}

classpaths.set(Exception, { path: "Exception", permanent: true });
TopLevel.Exception = Exception;

/**
 * Ruby's core `SystemStackError` (`vendor/ruby/v3.3.11/proc.c:4330-4331`), an
 * `Exception` subclass outside `StandardError` whose message is
 * `stack level too deep`. MRI raises it when the VM stack overflows
 * (`ruby_error_sysstack`, `:4331`); V8 raises a `RangeError` there instead,
 * so that `RangeError` is an instance of this class as well.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `SystemStackError`, which Rails
 * raises rather than defines.
 */
export class SystemStackError extends Exception {
  constructor(message: string = "stack level too deep") {
    super(message);
  }

  /** @noRailsEquivalent PERMANENT */
  static [Symbol.hasInstance](instance: unknown): boolean {
    return (
      Function.prototype[Symbol.hasInstance].call(this, instance) ||
      (this === SystemStackError &&
        instance instanceof RangeError &&
        instance.message === "Maximum call stack size exceeded") ||
      (this === SystemStackError &&
        instance instanceof Error &&
        instance.name === "InternalError" &&
        instance.message === "too much recursion")
    );
  }
}

classpaths.set(SystemStackError, { path: "SystemStackError", permanent: true });
TopLevel.SystemStackError = SystemStackError;

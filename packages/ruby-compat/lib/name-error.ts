import { classpaths, TopLevel } from "./classpath.js";
import { hiddenIvarGet, hiddenIvarSet } from "./ivar-table.js";
import { ArgumentError } from "./argument-error.js";
import { StandardError } from "./standard-error.js";

/**
 * Ruby's core `NameError` (`vendor/ruby/v3.3.11/error.c:3348`), its constructor
 * (`vendor/ruby/v3.3.11/error.c:3349` `name_err_initialize`) and its `name` reader
 * (`vendor/ruby/v3.3.11/error.c:3350` `name_err_name`). Rails does not declare this
 * class — `active_support/core_ext/name_error.rb` only *reopens* it to add
 * `missing_name` / `missing_name?`, which stay in `@blazetrails/activesupport`
 * and are mixed onto this prototype there. `@blazetrails/activesupport`'s index
 * re-exports the class, so that package's public surface is unchanged.
 *
 * It extends `StandardError`, mirroring Ruby's `NameError < StandardError`, so
 * a bare `rescue` (`e instanceof StandardError`) catches it as in Ruby.
 *
 * `name` is not Ruby's `NameError#name`. In Ruby that attribute holds the
 * missing constant segment — `safe_constantize`'s
 * `camel_cased_word.split("::").include?(e.name.to_s)` guard only makes sense
 * because it is one segment, not the whole path — and `NameError.new(msg, name)`
 * sets it explicitly. JS reserves `Error#name` for the class name, so the Ruby
 * attribute lives on `constantName`. It is NOT `missing_name`, which prepends
 * the receiver.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `NameError`, which Rails reopens
 * rather than defines.
 */
export class NameError extends StandardError {
  /**
   * Ruby's `NameError#name` (`vendor/ruby/v3.3.11/error.c:3350`): the missing constant
   * *segment*, not the path.
   *
   * @noRailsEquivalent PERMANENT — JS reserves `Error#name` for the class
   * name, so Ruby core's `NameError#name` reader is spelled `constantName`.
   */
  get constantName(): string | undefined {
    return (hiddenIvarGet(this, "name") as symbol | null)?.description;
  }

  #receiver: unknown;
  #hasReceiver: boolean;
  #localVariables: string[];

  constructor(
    message?: string,
    constantName?: string,
    options: { receiver?: unknown; localVariables?: string[] } = {},
  ) {
    super(message);
    hiddenIvarSet(this, "name", constantName == null ? null : Symbol.for(constantName));
    this.#hasReceiver = "receiver" in options;
    this.#receiver = options.receiver;
    this.#localVariables = options.localVariables ?? [];
  }

  /**
   * Ruby's `NameError#receiver` (`vendor/ruby/v3.3.11/error.c:2433` `name_err_receiver`).
   *
   * @noRailsEquivalent PERMANENT
   */
  receiver(): unknown {
    if (this.#hasReceiver) return this.#receiver;
    throw new ArgumentError("no receiver is available");
  }

  /**
   * Ruby's `NameError#local_variables` (`vendor/ruby/v3.3.11/error.c:2148` `name_err_local_variables`).
   *
   * @noRailsEquivalent PERMANENT — a JS frame exposes no locals, so the raiser
   * passes their names as the `localVariables` option.
   */
  localVariables(): string[] {
    return this.#localVariables;
  }
}

classpaths.set(NameError, { path: "NameError", permanent: true });
TopLevel.NameError = NameError;

import { classpaths, TopLevel } from "./classpath.js";
import { hiddenIvarGet, hiddenIvarSet } from "./ivar-table.js";
import { NameError } from "./name-error.js";

/**
 * Ruby's core `NoMethodError` (`vendor/ruby/v3.3.11/error.c:3360`), raised by the
 * `else super` arm of a `method_missing`. It subclasses {@link NameError}
 * because Ruby's does (`NoMethodError < NameError`), so a `rescue NameError`
 * site catches it.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `NoMethodError`, which Rails
 * inherits rather than defines.
 */
export class NoMethodError extends NameError {
  /**
   * Ruby's `NoMethodError.new(msg=nil, name=nil, args=nil, private=false,
   * receiver: nil)` (`vendor/ruby/v3.3.11/error.c:2186` `nometh_err_initialize`):
   * `msg`, `name` and `receiver:` go to `NameError#initialize`, and `args` /
   * `private` are set by `nometh_err_init_attr` (`vendor/ruby/v3.3.11/error.c:2162`).
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(
    message?: string,
    name?: string,
    args: unknown = null,
    priv = false,
    options: { receiver?: unknown } = {},
  ) {
    super(message, name, options);
    hiddenIvarSet(this, "args", args);
    hiddenIvarSet(this, "private_call?", priv);
  }

  /**
   * Ruby's `NoMethodError#args` (`vendor/ruby/v3.3.11/error.c:2457` `nometh_err_args`).
   *
   * @noRailsEquivalent PERMANENT
   */
  args(): unknown {
    return hiddenIvarGet(this, "args");
  }

  /**
   * Ruby's `NoMethodError#private_call?` (`vendor/ruby/v3.3.11/error.c:2470`
   * `nometh_err_private_call_p`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isPrivateCall(): boolean {
    return hiddenIvarGet(this, "private_call?") as boolean;
  }
}

classpaths.set(NoMethodError, { path: "NoMethodError", permanent: true });
TopLevel.NoMethodError = NoMethodError;

/**
 * A method call on a Ruby `nil` receiver at a ported call site: `nil` answers
 * no such method, so MRI's `raise_method_missing`
 * (`vendor/ruby/v3.3.11/vm_eval.c:971`) raises `NoMethodError`
 * "undefined method \`mid' for nil". Answers `recv` otherwise, so the call
 * site reads `rbNilCheck(parts[0], "length").length`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbNilCheck<T>(recv: T, mid: string): NonNullable<T> {
  if (recv == null) {
    throw new NoMethodError(`undefined method \`${mid}' for nil`, mid, [], false, {
      receiver: null,
    });
  }
  return recv;
}

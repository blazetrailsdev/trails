import { classpaths, TopLevel } from "./classpath.js";
import { ScriptError } from "./script-error.js";

/**
 * Ruby's core `SyntaxError` (`vendor/ruby/v3.3.11/error.c:3332`) — a
 * `ScriptError`. It is exported under its Ruby name, as `TypeError` and
 * `RangeError` are, so an importing file shadows the native `SyntaxError`.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `SyntaxError`, which Rails inherits
 * rather than defines.
 */
export class SyntaxError extends ScriptError {
  /**
   * Mirrors: Ruby's `SyntaxError#path` — vendor/ruby/v3.3.11/error.c:3340 `rb_attr(rb_eSyntaxError, path, ...)`, the path that failed to parse.
   *
   * @noRailsEquivalent PERMANENT
   */
  path: string | null = null;

  /**
   * Mirrors: Ruby's `SyntaxError#initialize` — vendor/ruby/v3.3.11/error.c:2635 `syntax_error_initialize`, whose bare form defaults the message to `"compile error"`.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(...args: ConstructorParameters<typeof Error>) {
    if (args.length === 0) {
      args = ["compile error"];
    }
    super(...args);
  }
}

classpaths.set(SyntaxError, { path: "SyntaxError", permanent: true });
TopLevel.SyntaxError = SyntaxError;

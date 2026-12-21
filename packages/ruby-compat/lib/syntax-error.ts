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
}

classpaths.set(SyntaxError, { path: "SyntaxError", permanent: true });
TopLevel.SyntaxError = SyntaxError;

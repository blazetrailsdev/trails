import { classpaths, TopLevel } from "./classpath.js";
import { Exception } from "./exception.js";

/**
 * Ruby's core `ScriptError` (`vendor/ruby/v3.3.11/error.c:3331`) — an
 * `Exception`, not a `StandardError`, so a bare `rescue` does not catch it.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `ScriptError`, which Rails inherits
 * rather than defines.
 */
export class ScriptError extends Exception {}

classpaths.set(ScriptError, { path: "ScriptError", permanent: true });
TopLevel.ScriptError = ScriptError;

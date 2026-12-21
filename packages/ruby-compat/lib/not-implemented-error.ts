import { classpaths, TopLevel } from "./classpath.js";
import { ScriptError } from "./script-error.js";

/**
 * Ruby's core `NotImplementedError` (`vendor/ruby/v3.3.11/error.c:3346`) — a
 * `ScriptError`, not a `StandardError`, raised by an abstract method's
 * `raise NotImplementedError`. That bare form carries the class name as its
 * message, which is why `message` defaults to `"NotImplementedError"`.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `NotImplementedError`, which Rails
 * inherits rather than defines.
 */
export class NotImplementedError extends ScriptError {}

classpaths.set(NotImplementedError, { path: "NotImplementedError", permanent: true });
TopLevel.NotImplementedError = NotImplementedError;

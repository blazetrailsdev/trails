import { classpaths, TopLevel } from "./classpath.js";
import { StandardError } from "./standard-error.js";

/**
 * Ruby's core `IOError` (`vendor/ruby/v3.3.11/io.c:15342`), a `StandardError`
 * subclass — what `rb_io_check_closed` raises with `"closed stream"` when a
 * stream method is reached on a descriptor that is already gone
 * (`vendor/ruby/v3.3.11/io.c:744`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IOError`, which Rails inherits
 * rather than defines.
 */
export class IOError extends StandardError {
  constructor(message?: string) {
    super(message ?? new.target.name);
    this.name = new.target.name;
  }
}

classpaths.set(IOError, { path: "IOError", permanent: true });
TopLevel.IOError = IOError;

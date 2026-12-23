import { excBacktrace, excCaptureBacktrace, excSetBacktrace } from "./backtrace-location.js";
import { rbObjDup } from "./include.js";
import { TypeError } from "./type-error.js";

/**
 * `rb_make_exception` and the backtrace half of `setup_exception`
 * (`vendor/ruby/v3.3.11/eval.c:833`, `:553`), which `raise exc` runs before it
 * jumps, for the one-argument form given an exception object: the exception to
 * throw is what `exc`'s own `exception` method answers. One with no backtrace
 * has it set, unless it is frozen. A frozen one that has a backtrace is dup'd,
 * and the dup keeps it. Native `throw` does none of these. The String and class
 * forms are `throw new RuntimeError(message)` and `throw new Klass()`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMakeException(exc: Error): Error {
  const exception = (exc as { exception?: unknown }).exception;
  let mesg = typeof exception === "function" ? (exception.call(exc) as unknown) : exc;
  if (!(mesg instanceof Error)) throw new TypeError("exception object expected");
  const bt = excBacktrace(mesg);
  if (bt !== null) {
    if (Object.isFrozen(mesg)) {
      mesg = rbObjDup(mesg);
      excSetBacktrace(mesg as Error, bt);
    }
  } else if (!Object.isFrozen(mesg)) {
    excCaptureBacktrace(mesg, rbMakeException);
  }
  return mesg as Error;
}

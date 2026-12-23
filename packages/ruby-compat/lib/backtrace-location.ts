import { getPath } from "./fs-adapter.js";
import { TypeError } from "./type-error.js";

/**
 * Ruby's `Thread::Backtrace::Location` (`vendor/ruby/v3.3.11/vm_backtrace.c:1345`),
 * one frame of `Exception#backtrace_locations`.
 *
 * MRI builds each one from the VM's frame record when the exception is raised.
 * V8 exposes structured `CallSite`s only to `Error.prepareStackTrace`, a
 * process-wide hook that runs at capture time. A reader holding the error
 * later cannot ask for them. So a `Location` is parsed back out of the frame's
 * `Error#stack` line, and `toString` formats it as MRI's `location_format`
 * does (`vm_backtrace.c:388-401`): `path:lineno:in `label'`.
 *
 * A frame with no position answers `lineno` 0, as MRI's `location_lineno`
 * does for a C frame (`vm_backtrace.c:187`). `column` has no MRI reader. It is the V8 column, which trails' template
 * source maps read where Ruby's `ErrorHighlight.spot` reads the frame's node.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Location {
  /**
   * `Thread::Backtrace::Location#path` (`vendor/ruby/v3.3.11/vm_backtrace.c:314`),
   * always a String. An `eval` frame answers `(eval at <caller>)`, MRI 3.3's
   * eval path (`vendor/ruby/v3.3.11/vm_eval.c:1628-1636`), an ES module frame
   * answers its filesystem path rather than its module URL (a browser
   * host's path adapter maps its `http:` module URLs back to files), and a frame with no
   * position answers its location text (`<anonymous>`, `native`).
   *
   * @noRailsEquivalent PERMANENT
   */
  readonly path: string;
  /** @noRailsEquivalent PERMANENT */
  readonly lineno: number;
  /** @noRailsEquivalent PERMANENT */
  readonly column: number;
  /** @noRailsEquivalent PERMANENT */
  readonly label: string | null;

  /** @noRailsEquivalent PERMANENT */
  constructor(frame: string) {
    frame = frame.trim();

    const mri = MRI_FRAME.exec(frame);
    if (mri) {
      this.path = mri[1];
      this.lineno = mri[2] === undefined ? 0 : Number(mri[2]);
      this.column = 0;
      this.label = mri[3] ?? null;
      return;
    }

    const gecko = NON_V8_FRAME.exec(frame);
    const label =
      /^at\s+(?:async\s+)?(new\s+)?(?:(get|set)\s+)?([^\s(]+)(?:\s+\[as\s+[^\]]+\])?\s*\(/.exec(
        frame,
      ) ??
      (gecko && /^(?:[\w ]+\*|(get|set) )?(?:.*[/.])?([^/.<*\s]+)[/<*]*$/.exec(gecko[1]));
    this.label = label
      ? label[1] && !gecko
        ? "initialize"
        : `${label[3] ?? label[2]}`.replace(/^.*\./, "") +
          ((gecko ? label[1] : label[2]) === "set" ? "=" : "")
      : null;

    const body = frame.replace(/^at\s+(?:async\s+)?/, "");
    const location = gecko
      ? gecko[2]
      : body.endsWith(")") && body.includes(" (")
        ? body.slice(body.indexOf(" (") + 2, -1)
        : body;
    const path = /^(.+):\d+:\d+$/.exec(location);
    if (location.startsWith("eval at ")) {
      this.path = `(${location.slice(0, location.lastIndexOf(", "))})`;
    } else {
      const file = path ? path[1] : location;
      const fileURLToPath = getPath().fileURLToPath;
      this.path =
        fileURLToPath && /^[a-z][a-z\d+.-]*:\/\//i.test(file) ? fileURLToPath(file) : file;
    }

    const position = /:(\d+):(\d+)\)?$/.exec(frame);
    this.lineno = position ? Number(position[1]) : 0;
    this.column = position ? Number(position[2]) : 0;
  }

  /**
   * `Thread::Backtrace::Location#base_label` (`vendor/ruby/v3.3.11/vm_backtrace.c:284`):
   * the label without its `block in` prefix.
   *
   * @noRailsEquivalent PERMANENT
   */
  baseLabel(): string | null {
    return this.label === null ? null : this.label.replace(/^block (?:\(\d+ levels\) )?in /, "");
  }

  /**
   * `Thread::Backtrace::Location#absolute_path` (`vendor/ruby/v3.3.11/vm_backtrace.c:382`).
   *
   * @noRailsEquivalent PERMANENT
   */
  absolutePath(): string {
    return this.path.startsWith("file://") ? decodeURIComponent(this.path.slice(7)) : this.path;
  }

  /**
   * `Thread::Backtrace::Location#to_s` (`vendor/ruby/v3.3.11/vm_backtrace.c:439`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toString(): string {
    const position = this.lineno !== 0 ? `:${this.lineno}` : "";
    return `${this.path}${position}:in ${this.label === null ? "unknown method" : `\`${this.label}'`}`;
  }
}

const MRI_FRAME = /^(.+?)(?::(\d+))?:in (?:`([^']*)'|unknown method)$/;

const NON_V8_FRAME =
  /^(?:async\*)?((?:[\w ]+\*|[gs]et )?[^\s@:]*|global code|eval code|module code)@(.*(?::\d+:\d+|\[native code\]))$/;

const SEND_FRAME = /^\s+at\s+(?:async\s+)?(?:sendInternal|rbFSend)\s.*\bobject\.[jt]s:/;

const setBacktraces = new WeakMap<Error, string[] | null>();

/**
 * `Exception#backtrace_locations` (`vendor/ruby/v3.3.11/error.c:1789`): nil for an
 * exception that was never raised, else one `Location` per frame. Dispatches
 * to the receiver's own `backtraceLocations` override, as a Ruby call would.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excBacktraceLocations(exc: Error): Location[] | null {
  const override = (exc as Error & { backtraceLocations?: () => Location[] | null })
    .backtraceLocations;
  if (typeof override === "function") return override.call(exc);
  const stack = exc.stack;
  if (stack == null) return null;
  return stack
    .split("\n")
    .filter(
      (line) =>
        (/^\s+at\s/.test(line) ||
          (/^ {4}\S/.test(line) && MRI_FRAME.test(line.trim())) ||
          NON_V8_FRAME.test(line)) &&
        !SEND_FRAME.test(line) &&
        !/^(?:sendInternal|rbFSend)@.*\bobject\.[jt]s:/.test(line),
    )
    .map((line) => new Location(line));
}

/**
 * `Exception#backtrace` (`vendor/ruby/v3.3.11/error.c:1741` `exc_backtrace`): nil for
 * an exception that was never raised, else one String per frame. Dispatches to
 * the receiver's own `backtrace` override, as a Ruby call would.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excBacktrace(exc: Error): string[] | null {
  const override = (exc as Error & { backtrace?: () => string[] | null }).backtrace;
  if (typeof override === "function") return override.call(exc);
  const bt = setBacktraces.get(exc);
  if (bt !== undefined) return bt;
  const locations = excBacktraceLocations(exc);
  if (locations === null) return null;
  return locations.map((location) => location.toString());
}

/**
 * `rb_check_backtrace` (`vendor/ruby/v3.3.11/error.c:1800-1820`): nil stays nil, a
 * String is wrapped as a one-element Array, and anything but an Array of
 * Strings raises `TypeError`.
 */
function rbCheckBacktrace(bt: unknown): string[] | null {
  const err = "backtrace must be Array of String";

  if (bt != null) {
    if (typeof bt === "string") return [bt];
    if (!Array.isArray(bt)) {
      throw new TypeError(err);
    }
    for (const e of bt) {
      if (typeof e !== "string") {
        throw new TypeError(err);
      }
    }
  }
  return (bt ?? null) as string[] | null;
}

/**
 * `Exception#set_backtrace` (`vendor/ruby/v3.3.11/error.c:1833` `exc_set_backtrace`),
 * which `raise klass, message, backtrace` calls: the frames replace the
 * exception's own, under the header line V8 keeps the message in.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function excSetBacktrace(exc: Error, bt: string | string[] | null): string[] | null {
  const checked = rbCheckBacktrace(bt);
  setBacktraces.set(exc, checked);
  if (checked !== null) {
    exc.stack = [`${exc.name}: ${exc.message}`, ...checked.map((frame) => `    ${frame}`)].join(
      "\n",
    );
  }
  return checked;
}

/**
 * `rb_make_exception` and the backtrace half of `setup_exception`
 * (`vendor/ruby/v3.3.11/eval.c:833`, `:553`), which `raise exc` runs before it
 * jumps: the exception to throw is what `exc`'s own `exception` method
 * answers, with a backtrace set when it has none. Native `throw` does neither.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMakeException(exc: unknown): Error {
  const exception = (exc as { exception?: unknown } | null | undefined)?.exception;
  const mesg = typeof exception === "function" ? (exception.call(exc) as unknown) : exc;
  if (!(mesg instanceof Error)) throw new TypeError("exception object expected");
  if (excBacktrace(mesg) === null) {
    (Error as { captureStackTrace?: (exc: object, fn: unknown) => void }).captureStackTrace?.(
      mesg,
      rbMakeException,
    );
  }
  return mesg;
}

/**
 * `Kernel#caller` (`vendor/ruby/v3.3.11/vm_backtrace.c:1233` `rb_f_caller`): the
 * frames above the method calling it, each as `Exception#backtrace` spells it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbFCaller(): string[] {
  return rbFCallerLocations()
    .slice(1)
    .map((location) => location.toString());
}

/**
 * `Kernel#caller_locations` (`vendor/ruby/v3.3.11/vm_backtrace.c:1261`
 * `rb_f_caller_locations`): the frames `caller` answers, each a `Location`,
 * from the `start`th above the method calling it, and at most `length` of them.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbFCallerLocations(start = 1, length: number | null = null): Location[] {
  const V8Error = Error as {
    stackTraceLimit?: number;
    captureStackTrace?: (exc: object, fn: unknown) => void;
  };
  const exc = new Error();
  const stackTraceLimit = V8Error.stackTraceLimit;
  V8Error.stackTraceLimit = Infinity;
  try {
    V8Error.captureStackTrace?.(exc, rbFCallerLocations);
  } finally {
    V8Error.stackTraceLimit = stackTraceLimit;
  }
  return (excBacktraceLocations(exc) ?? []).slice(
    start,
    length === null ? undefined : start + length,
  );
}

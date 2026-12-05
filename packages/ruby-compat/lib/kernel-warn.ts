import { ArgumentError } from "./argument-error.js";
import { stderr } from "./process-adapter.js";
import { rbBuiltinClassName } from "./object.js";
import { isSymbol, symbolToS } from "./symbol.js";
import { TypeError } from "./type-error.js";
import { verbose } from "./verbose.js";

const WARNING_CATEGORIES: Record<string, boolean> = {
  ":deprecated": false,
  ":experimental": true,
  ":performance": false,
};

/**
 * `Kernel#warn` (`vendor/ruby/v3.3.11/warning.rb:50-52`, `error.c:555` `rb_warn_m`), which
 * writes nothing at all while `$VERBOSE` is `nil` (`error.c:561`, `!NIL_P(ruby_verbose)`) —
 * `false` still warns, so the guard is against `nil` alone — and terminates each
 * message with a newline where it lacks one (`error.c:573`).
 *
 * `category:` names a warning category (`error.c:168` `rb_warning_category_from_name`) and a
 * disabled one writes nothing (`error.c:157,198`); `:deprecated` and `:performance` start disabled.
 *
 * `uplevel:` prefixes the output with `path:line: warning: ` for the frame that many levels above
 * the caller (`error.c:563-586`), or with a bare `warning: ` where there is no such frame, and
 * raises `ArgumentError` for a negative level (`error.c:565-567`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#warn`, which Rails calls without
 * defining.
 * @nativeForm none
 */
export function warn(
  ...msgs: (string | { uplevel?: number | null; category?: string | null })[]
): void {
  const last = msgs[msgs.length - 1];
  const { uplevel = null, category = null } =
    typeof last === "object" ? (msgs.pop() as typeof last) : {};
  if (msgs.length === 0 || verbose() == null) return;
  let location: RegExpExecArray | null = null;
  if (uplevel != null) {
    if (uplevel < 0) throw new ArgumentError(`negative level (${uplevel})`);
    const frame = new Error().stack?.split("\n")[2 + uplevel] ?? "";
    location = /(?:\(|at )(?:file:\/\/)?([^()\s]+):(\d+):\d+\)?$/.exec(frame.trim());
  }
  if (category != null) {
    if (!WARNING_CATEGORIES[rbWarningCategoryFromName(category)]) return;
  }
  const str =
    uplevel == null
      ? ""
      : location == null
        ? "warning: "
        : `${location[1]}:${location[2]}: warning: `;
  stderr.write(
    str + (msgs as string[]).map((msg) => (msg.endsWith("\n") ? msg : `${msg}\n`)).join(""),
  );
}

/**
 * `rb_warning_category_from_name` (`vendor/ruby/v3.3.11/error.c:168-178`): the
 * category a Symbol names, raising with the Symbol's name for an unknown one.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function rbWarningCategoryFromName(category: string): string {
  if (!isSymbol(category)) {
    throw new TypeError(`wrong argument type ${rbBuiltinClassName(category)} (expected Symbol)`);
  }
  if (!Object.hasOwn(WARNING_CATEGORIES, category)) {
    throw new ArgumentError(`unknown category: ${symbolToS(category)}`);
  }
  return category;
}

/**
 * `Warning.[]` (`vendor/ruby/v3.3.11/error.c:226-230` `rb_warning_s_aref`): whether
 * `category` is enabled.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function rbWarningSAref(category: string): boolean {
  return WARNING_CATEGORIES[rbWarningCategoryFromName(category)];
}

/**
 * `Warning.[]=` (`vendor/ruby/v3.3.11/error.c:241-251` `rb_warning_s_aset`): enables
 * `category` for a truthy `flag`, disables it otherwise, and answers `flag`.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function rbWarningSAset<T>(category: string, flag: T): T {
  WARNING_CATEGORIES[rbWarningCategoryFromName(category)] = flag != null && flag !== false;
  return flag;
}

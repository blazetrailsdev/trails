import { regexpEscape } from "../regexp.js";
import { rbRegexp } from "./support.js";

/**
 * Ruby core `String#split` (`vendor/ruby/v3.3.11/string.c:8757` `rb_str_split_m`). A nil or
 * `" "` pattern is awk mode (leading whitespace dropped, runs of whitespace
 * separate); a String pattern is literal; captures are spliced into the
 * result; `limit` 0 drops trailing empty fields, a positive `limit` caps the
 * field count, a negative one keeps everything.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function stringSplit(
  string: string,
  pattern: string | RegExp | null = null,
  limit: number = 0,
): string[] {
  if (limit === 1) return string.length === 0 ? [] : [string];
  const len = string.length;
  if (pattern == null || pattern === " ") {
    string = string.replace(/^[\t\n\v\f\r ]+/, "");
    pattern = /[\t\n\v\f\r ]+/;
  }
  const re = rbRegexp(
    typeof pattern === "string" ? new RegExp(regexpEscape(pattern)) : pattern,
    "g",
  );
  const result: string[] = [];
  let beg = 0;
  let fields = 0;
  for (const m of string.matchAll(re)) {
    if (limit > 0 && fields >= limit - 1) break;
    if (
      m[0].length === 0 &&
      (m.index === beg || (m.index > 0 && string.codePointAt(m.index - 1)! > 0xffff))
    )
      continue;
    result.push(string.slice(beg, m.index));
    fields++;
    for (const capture of m.slice(1)) if (capture !== undefined) result.push(capture);
    beg = m.index + m[0].length;
  }
  if (len === 0) return result;
  result.push(string.slice(beg));
  if (limit === 0) while (result.length > 0 && result[result.length - 1] === "") result.pop();
  return result;
}

import { ArgumentError } from "./argument-error.js";
import { rbInspect } from "./object.js";

/**
 * `vendor/ruby/v3.3.11/lib/shellwords.rb:70` — `Shellwords`, answering only the
 * functions trails' ports call.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Shellwords`.
 */
export const Shellwords = {
  /**
   * `vendor/ruby/v3.3.11/lib/shellwords.rb:191` — `Shellwords.shelljoin`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Shellwords.join`.
   */
  join(array: readonly unknown[]): string {
    return array.map((arg) => Shellwords.escape(arg)).join(" ");
  },

  /**
   * `vendor/ruby/v3.3.11/lib/shellwords.rb:90` — `Shellwords.shellsplit`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Shellwords.shellwords`.
   */
  shellwords(line: string): string[] {
    const words: string[] = [];
    let field = "";
    const re =
      /[ \t\r\n\f\v]*(?:([^ \t\r\n\f\v\\'"]+)|'([^']*)'|"((?:[^"\\]|\\.)*)"|(\\.?)|([^ \t\r\n\f\v]))([ \t\r\n\f\v]|$(?![\s\S]))?/gsy;
    for (const match of line.matchAll(re)) {
      const [matched, word, sq, dq, esc, garbage, sep] = match;
      if (garbage !== undefined) throw new ArgumentError(`Unmatched quote: ${rbInspect(line)}`);
      field += word ?? sq ?? dq?.replace(/\\([$`"\\\n])/g, "$1") ?? esc.replace(/\\(.)/g, "$1");
      if (sep !== undefined || match.index + matched.length === line.length) {
        words.push(field);
        field = "";
      }
    }
    return words;
  },

  /**
   * `vendor/ruby/v3.3.11/lib/shellwords.rb:119` — `Shellwords.split`, the alias of
   * `shellsplit`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Shellwords.split`.
   */
  split(line: string): string[] {
    return Shellwords.shellwords(line);
  },

  /**
   * `vendor/ruby/v3.3.11/lib/shellwords.rb:150` — `Shellwords.escape`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Shellwords.escape`.
   */
  escape(str: unknown): string {
    let s = String(str);

    if (s === "") return "''";

    s = s.replace(/[^A-Za-z0-9_\-.,:+/@\n]/gu, "\\$&");

    s = s.replace(/\n/g, "'\n'");

    return s;
  },
};

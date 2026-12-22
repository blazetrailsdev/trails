import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { inflections } from "./inflector/inflections.js";
import { NameError } from "./core-ext/name-error.js";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { type ConstantTable, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ActiveSupport } from "./namespaces.js";
import * as Inflector from "./inflector.js";
import { I18n } from "./i18n.js";

/** @internal */
function applyInflections(
  word: string,
  rules: { rule: RegExp; replacement: string }[],
  locale = "en",
): string {
  let result = word;

  if (word.length === 0 || inflections(locale).uncountables.isUncountable(result)) {
    return result;
  } else {
    for (const { rule, replacement } of rules) {
      if (rule.test(result)) {
        result = result.replace(rule, replacement);
        break;
      }
    }
    return result;
  }
}

export function pluralize(word: string, locale?: string): string;
export function pluralize(word: string, count: number | null, locale?: string): string;
export function pluralize(word: string, count?: number | string | null, locale = "en"): string {
  if (typeof count === "string") locale = count;
  if (count === 1) {
    return word;
  } else {
    return applyInflections(word, inflections(locale).plurals, locale);
  }
}

export function singularize(word: string, locale = "en"): string {
  return applyInflections(word, inflections(locale).singulars, locale);
}

/** @perf 10x — PERMANENT */
const _camelizeMemo = new WeakMap<RegExp, Map<string, string>>();

/** @perf 10x — PERMANENT */
export function camelize(
  term: string,
  uppercaseFirstLetter: boolean | "upper" | "lower" = true,
): string {
  let string = String(term);
  const lower =
    uppercaseFirstLetter == null ||
    uppercaseFirstLetter === false ||
    uppercaseFirstLetter === "lower";
  let memo = _camelizeMemo.get(inflections().acronymsCamelizeRegex);
  if (memo === undefined || memo.size >= 4096) {
    memo = new Map();
    _camelizeMemo.set(inflections().acronymsCamelizeRegex, memo);
  }
  const memoKey = (lower ? "l" : "u") + string;
  const memoized = memo.get(memoKey);
  if (memoized !== undefined) return memoized;
  if (lower) {
    string = string.replace(inflections().acronymsCamelizeRegex, (match) => match.toLowerCase());
  } else if (/^[a-z\d]*$/.test(string)) {
    const capitalized =
      inflections().acronyms.get(string) ??
      string.charAt(0).toUpperCase() + string.slice(1).toLowerCase();
    memo.set(memoKey, capitalized);
    return capitalized;
  } else {
    string = string.replace(
      /^[a-z\d]*/,
      (match) =>
        inflections().acronyms.get(match) ??
        match.charAt(0).toUpperCase() + match.slice(1).toLowerCase(),
    );
  }
  string = string.replace(/(?:_|(\/))([a-z\d]*)/gi, (_match, slash, word) => {
    const substituted =
      inflections().acronyms.get(word) ??
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    return slash ? `::${substituted}` : substituted;
  });
  memo.set(memoKey, string);
  return string;
}

export function underscore(camelCasedWord: string): string {
  if (!/[A-Z-]|::/.test(camelCasedWord)) return camelCasedWord;

  let word = camelCasedWord;

  word = word.replace(/::/g, "/");

  if (inflections().acronyms.size > 0) {
    word = word.replace(inflections().acronymsUnderscoreRegex, (_match, pre, acronym) => {
      return (pre ? "_" : "") + acronym.toLowerCase();
    });
  }

  word = word.replace(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z\d])(?=[A-Z])/g, "_");
  word = word.replace(/-/g, "_");
  word = word.toLowerCase();

  return word;
}

/** @perf 9.7x — PERMANENT */
const _humanizeMemo = new Map<string, string>();
/** @perf 9.7x — PERMANENT */
let _humanizeMemoHumans: { rule: RegExp | string; replacement: string }[] = [];
/** @perf 9.7x — PERMANENT */
let _humanizeMemoAcronyms = new Map<string, string>();

/** @perf 9.7x — PERMANENT */
function _humanizeMemoFresh(): boolean {
  const { humans, acronyms } = inflections();
  if (
    humans.length !== _humanizeMemoHumans.length ||
    acronyms.size !== _humanizeMemoAcronyms.size
  ) {
    return false;
  }
  for (let i = 0; i < humans.length; i++) {
    if (
      humans[i].rule !== _humanizeMemoHumans[i].rule ||
      humans[i].replacement !== _humanizeMemoHumans[i].replacement
    ) {
      return false;
    }
  }
  for (const [match, acronym] of acronyms) {
    if (_humanizeMemoAcronyms.get(match) !== acronym) return false;
  }
  return true;
}

export function humanize(
  lowerCaseAndUnderscoredWord: string,
  options: { capitalize?: boolean; keepIdSuffix?: boolean } = {},
): string {
  const { capitalize: cap = true, keepIdSuffix = false } = options;
  let result = String(lowerCaseAndUnderscoredWord ?? "");
  if (!_humanizeMemoFresh() || _humanizeMemo.size >= 4096) {
    _humanizeMemo.clear();
    _humanizeMemoHumans = inflections().humans.map((human) => ({ ...human }));
    _humanizeMemoAcronyms = new Map(inflections().acronyms);
  }
  const memoKey = (cap ? "c" : "-") + (keepIdSuffix ? "k" : "-") + result;
  const memoized = _humanizeMemo.get(memoKey);
  if (memoized !== undefined) return memoized;

  for (const { rule, replacement } of inflections().humans) {
    if (typeof rule === "string") {
      if (result.includes(rule)) {
        result = result.replace(rule, replacement);
        break;
      }
    } else {
      if (rule.test(result)) {
        result = result.replace(rule, replacement);
        break;
      }
    }
  }

  result = result.replaceAll("_", " ");
  result = result.replace(/^\s+/, "");
  if (!keepIdSuffix && lowerCaseAndUnderscoredWord?.endsWith("_id")) {
    if (result.endsWith(" id")) result = result.slice(0, -" id".length);
  }

  result = result.replace(/([\p{Alpha}\d]+)/giu, (match) => {
    match = match.toLowerCase();
    return inflections().acronyms.get(match) ?? match;
  });

  if (cap) {
    result = result.replace(/^\p{Alpha}/u, (match) => {
      match = match.toUpperCase();
      return match;
    });
  }

  _humanizeMemo.set(memoKey, result);
  return result;
}

export function upcaseFirst(string: string): string {
  return string.length > 0 ? string[0].toUpperCase().concat(string.slice(1)) : "";
}

export function downcaseFirst(string: string): string {
  return string.length > 0 ? string[0].toLowerCase().concat(string.slice(1)) : "";
}

export function titleize(word: string, options: { keepIdSuffix?: boolean } = {}): string {
  return humanize(underscore(word), { keepIdSuffix: options.keepIdSuffix }).replace(
    /(?<![\p{L}\p{M}\p{N}_])(?<!\w['’`()])\p{Lowercase}/gu,
    (match) => capitalize(match, []),
  );
}

export const camelcase = camelize;

export const titlecase = titleize;

export function tableize(className: string): string {
  return pluralize(underscore(className));
}

export function classify(tableName: string): string {
  return camelize(singularize(String(tableName).replace(/.*\./, "")));
}

export function dasherize(underscoredWord: string): string {
  return underscoredWord.replace(/_/g, "-");
}

export function demodulize(path: string): string {
  const idx = path.lastIndexOf("::");
  if (idx >= 0) {
    return path.slice(idx + 2);
  }
  return path;
}

export function deconstantize(path: string): string {
  const idx = path.lastIndexOf("::");
  if (idx >= 0) {
    return path.slice(0, idx);
  }
  return "";
}

export function constantize<K extends keyof ConstantTable>(camelCasedWord: K): ConstantTable[K];
export function constantize(camelCasedWord: string): unknown;
export function constantize(camelCasedWord: string): unknown {
  return constGet(Object, camelCasedWord);
}

export function safeConstantize<K extends keyof ConstantTable>(
  camelCasedWord: K,
): ConstantTable[K] | null;
export function safeConstantize(camelCasedWord: string): unknown;
export function safeConstantize(camelCasedWord: string): unknown {
  try {
    return ActiveSupport.Inflector.constantize(camelCasedWord);
  } catch (e) {
    if (e instanceof NameError) {
      const name = e.constantName;
      if (name && !(camelCasedWord.split("::").includes(name) || name === camelCasedWord)) {
        throw e;
      }
      return null;
    } else if (e instanceof LoadError) {
      const message = rbObjRespondTo(e, "originalMessage")
        ? (e as LoadError & { originalMessage(): string }).originalMessage()
        : e.message;
      const constantName = camelCasedWord.split("::").find((part) => part !== "") ?? camelCasedWord;
      if (!message.includes(`Unable to autoload constant ${constantName}`)) throw e;
      return null;
    }
    throw e;
  }
}

export function foreignKey(
  className: string,
  separateClassNameAndIdWithUnderscore: boolean = true,
): string {
  return underscore(demodulize(className)) + (separateClassNameAndIdWithUnderscore ? "_id" : "id");
}

export function ordinal(number: number): string {
  return String(I18n.translate("number.nth.ordinals", { number }));
}

export function ordinalize(number: number): string {
  return String(I18n.translate("number.nth.ordinalized", { number }));
}

export { parameterize } from "./transliterate.js";

ActiveSupport.Inflector = { ...Inflector };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Inflector, null, "ActiveSupport::Inflector"]]);

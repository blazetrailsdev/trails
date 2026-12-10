import { rbConstGet } from "@blazetrails/ruby-compat/variable";
import { hashAref, hashDelete } from "@blazetrails/ruby-compat/hash";
import { KeyError as RubyKeyError } from "@blazetrails/ruby-compat/key-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbInspect, toS } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { YAML } from "@blazetrails/ruby-compat/yaml";

import { Pagy } from "../../pagy.js";
import { P11n } from "./p11n.js";

// eslint-disable-next-line blazetrails/no-ruby-compat-reimplementation -- `class KeyError < KeyError; end` (`pagy/modules/i18n/i18n.rb:9`).
export class KeyError extends RubyKeyError {}

type Dictionary = Record<string, string>;
type Rule = { pluralFor(n?: number): string };
type Locale = [Dictionary, Rule];

let pathnames: Pathname[] | undefined;
let locales: Record<string, Locale> | undefined;

export interface I18n {
  KeyError: typeof KeyError;
  P11n: typeof P11n;
  LOCALE_PATTERN: RegExp;
  pathnames(): Pathname[];
  locales(): Record<string, Locale>;
  setLocale(value: unknown): void;
  locale(): string;
  translate(key: string, options?: Record<string, unknown>): string;
  /** @internal */
  load(options?: { locale?: string }): Locale;
  /** @internal */
  dotifyKeys(initial: object, prefix?: string): Dictionary;
}

export const I18n: I18n = {
  KeyError,
  P11n,
  LOCALE_PATTERN: /^[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*$/,

  pathnames(): Pathname[] {
    return (pathnames ??= [Pagy.ROOT.join("locales")]);
  },

  locales(): Record<string, Locale> {
    return (locales ??= {});
  },

  setLocale(value: unknown): void {
    Thread.current().set("pagy_locale", I18n.LOCALE_PATTERN.exec(toS(value))?.[0] ?? null);
  },

  locale(): string {
    return (Thread.current().get("pagy_locale") as string | null) ?? "en";
  },

  translate(key, options = {}) {
    const [data, p11n] = I18n.locales()[I18n.locale()] ?? I18n.load();
    if (data[key] == null && options.count != null && options.count !== false) {
      key += `.${p11n.pluralFor(options.count as number)}`;
    }

    const translation = data[key];
    if (translation == null) return `[translation missing: "${key}"]`;

    return translation.replace(/%{[^}]+?}/g, (match) => {
      const name = match.slice(2, -1);
      return Object.hasOwn(options, name)
        ? typeof options[name] === "string"
          ? options[name]
          : toS(options[name])
        : match;
    });
  },

  /**
   * @internal
   * @missingRailsName path — PERMANENT
   */
  load({ locale = I18n.locale() } = {}): Locale {
    const path = [...I18n.pathnames()]
      .reverse()
      .map((p) => p.join(`${locale}.yml`))
      .find((p) => p.isExist());
    if (path == null) {
      warn(
        `Pagy::I18n: missing dictionary file for ${rbInspect(locale)} locale; using "en" instead`,
      );
      return (I18n.locales()[locale] = I18n.locales()["en"] ?? I18n.load({ locale: "en" }));
    }

    const dictionary = hashAref(YAML.loadFile(toS(path)) as object, locale) as object;
    const pagy = hashAref(dictionary, "pagy") as object | null;
    if (pagy == null) throw new KeyError(`missing 'pagy' key in ${rbInspect(locale)} locale`);

    const p11n = hashDelete(pagy, "p11n") as keyof typeof P11n | null;
    if (p11n == null) throw new KeyError(`missing 'p11n' key in ${rbInspect(locale)} locale`);

    return (I18n.locales()[locale] = [
      I18n.dotifyKeys(dictionary),
      rbConstGet(P11n, p11n, true) as (typeof P11n)[keyof typeof P11n],
    ]);
  },

  /** @internal */
  dotifyKeys(initial, prefix = "") {
    const hash: Dictionary = {};
    for (const [k, value] of initial instanceof Map ? initial : Object.entries(initial)) {
      const key = `${prefix}${k}`;
      if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        Object.assign(hash, I18n.dotifyKeys(value as object, `${key}.`));
      } else {
        hash[key] = value as string;
      }
    }
    return hash;
  },
};

Pagy.I18n = I18n;

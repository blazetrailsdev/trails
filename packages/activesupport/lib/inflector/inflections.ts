import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { include, rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbInspect } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { regexpEscape, regexpEscapeUnicode } from "@blazetrails/ruby-compat/regexp";
import { I18n } from "../i18n.js";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";

export interface InflectionRule {
  rule: RegExp;
  replacement: string;
}

export interface HumanRule {
  rule: RegExp | string;
  replacement: string;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Enumerable`; the class/interface merge is how the mixin surfaces on the type side. */
export class Uncountables {
  private _members: string[];
  private _pattern: RegExp | null;

  constructor() {
    this._members = [];
    this._pattern = null;
  }

  each(block: (word: string) => void): string[] {
    for (const word of this._members) block(word);
    return this._members;
  }

  pop(): string | null {
    return this._members.pop() ?? null;
  }

  isEmpty(): boolean {
    return this._members.length === 0;
  }

  toS(): string {
    return rbInspect(this._members);
  }

  equals(other: unknown): boolean {
    return rbEqual(this._members, other);
  }

  toA(): string[] {
    return this._members;
  }

  toAry(): string[] {
    return this._members;
  }

  delete(entry: string): void {
    let index: number;
    while ((index = this._members.indexOf(entry)) !== -1) this._members.splice(index, 1);
    this._pattern = null;
  }

  append(word: string): this {
    word = word.toLowerCase();
    this._members.push(word);
    this._pattern = null;
    return this;
  }

  flatten(): string[] {
    return rbObjDup(this._members);
  }

  add(words: (string | string[])[]): this {
    words = words.flat().map((word) => word.toLowerCase());
    this._members.push(...(words as string[]));
    this._pattern = null;
    return this;
  }

  isUncountable(str: string): boolean {
    if (this._pattern === null) {
      const membersPattern =
        this._members.map((w) => regexpEscapeUnicode(regexpEscape(w))).join("|") || "(?!)";
      this._pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${membersPattern})$`, "iu");
    }
    return this._pattern.test(str);
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Enumerable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface Uncountables {
  [Symbol.iterator](): IterableIterator<string>;
}

include(Uncountables, Enumerable);

export class Inflections {
  plurals!: InflectionRule[];
  singulars!: InflectionRule[];
  uncountables!: Uncountables;
  humans!: HumanRule[];
  acronyms!: Map<string, string>;
  acronymRegex!: RegExp;
  acronymsCamelizeRegex!: RegExp;
  acronymsUnderscoreRegex!: RegExp;

  private static instances: Map<string, Inflections> = new Map();
  private static _enInstance: Inflections | null = null;

  static instance(locale: string = "en"): Inflections {
    if (locale === "en") return (this._enInstance ??= new Inflections());

    if (!this.instances.has(locale)) {
      this.instances.set(locale, new Inflections());
    }
    return this.instances.get(locale)!;
  }

  static instanceOrFallback(locale: string): Inflections {
    if (locale === "en") return (this._enInstance ??= new Inflections());

    for (const k of I18n.fallbacks().get(locale)) {
      if (k === "en" && this._enInstance) return this._enInstance;
      if (this.instances.has(k)) return this.instances.get(k)!;
    }
    return this.instance(locale);
  }

  constructor() {
    this.plurals = [];
    this.singulars = [];
    this.uncountables = new Uncountables();
    this.humans = [];
    this.acronyms = new Map();
    this.defineAcronymRegexPatterns();
  }

  initializeDup(orig: Inflections): void {
    for (const scope of ["plurals", "singulars", "uncountables", "humans", "acronyms"]) {
      Object.assign(this, { [scope]: rbObjDup(rbFSend(orig, scope)) });
    }
    this.defineAcronymRegexPatterns();
  }

  static clear(locale: string = "en"): void {
    if (locale === "en") this._enInstance = null;
    this.instances.delete(locale);
  }

  /** @missingRailsCall prepend — PERMANENT */
  plural(rule: RegExp | string, replacement: string): void {
    if (typeof rule === "string") {
      this.uncountables.delete(rule);
      rule = new RegExp(rule, "i");
    }
    this.uncountables.delete(replacement);
    this.plurals.unshift({ rule, replacement });
  }

  /** @missingRailsCall prepend — PERMANENT */
  singular(rule: RegExp | string, replacement: string): void {
    if (typeof rule === "string") {
      this.uncountables.delete(rule);
      rule = new RegExp(rule, "i");
    }
    this.uncountables.delete(replacement);
    this.singulars.unshift({ rule, replacement });
  }

  irregular(singular: string, plural: string): void {
    this.uncountables.delete(singular);
    this.uncountables.delete(plural);

    const s0 = singular[0];
    const sRest = singular.slice(1);
    const p0 = plural[0];
    const pRest = plural.slice(1);

    if (s0.toUpperCase() === p0.toUpperCase()) {
      this.plural(new RegExp(`(${s0})${sRest}$`, "i"), `$1${pRest}`);
      this.plural(new RegExp(`(${p0})${pRest}$`, "i"), `$1${pRest}`);
      this.singular(new RegExp(`(${s0})${sRest}$`, "i"), `$1${sRest}`);
      this.singular(new RegExp(`(${p0})${pRest}$`, "i"), `$1${sRest}`);
    } else {
      this.plural(new RegExp(`${s0.toUpperCase()}(?i:${sRest})$`), p0.toUpperCase() + pRest);
      this.plural(new RegExp(`${s0.toLowerCase()}(?i:${sRest})$`), p0.toLowerCase() + pRest);
      this.plural(new RegExp(`${p0.toUpperCase()}(?i:${pRest})$`), p0.toUpperCase() + pRest);
      this.plural(new RegExp(`${p0.toLowerCase()}(?i:${pRest})$`), p0.toLowerCase() + pRest);
      this.singular(new RegExp(`${s0.toUpperCase()}(?i:${sRest})$`), s0.toUpperCase() + sRest);
      this.singular(new RegExp(`${s0.toLowerCase()}(?i:${sRest})$`), s0.toLowerCase() + sRest);
      this.singular(new RegExp(`${p0.toUpperCase()}(?i:${pRest})$`), s0.toUpperCase() + sRest);
      this.singular(new RegExp(`${p0.toLowerCase()}(?i:${pRest})$`), s0.toLowerCase() + sRest);
    }
  }

  uncountable(...words: (string | string[])[]): void {
    this.uncountables.add(words);
  }

  acronym(word: string): void {
    this.acronyms.set(word.toLowerCase(), word);
    this.defineAcronymRegexPatterns();
  }

  private defineAcronymRegexPatterns(): void {
    const sortedAcronyms = isEmpty(this.acronyms)
      ? []
      : [...this.acronyms.values()].sort((a, b) => b.length - a.length);
    this.acronymRegex =
      sortedAcronyms.length === 0 ? /(?=a)b/ : new RegExp(sortedAcronyms.join("|"));
    this.acronymsCamelizeRegex = new RegExp(
      `^(?:(?:${this.acronymRegex.source})(?=\\b|[A-Z_])|\\w)`,
    );
    this.acronymsUnderscoreRegex = new RegExp(
      `(?:(?<=([A-Za-z\\d]))|\\b)((?:${this.acronymRegex.source}))(?=\\b|[^a-z])`,
      "g",
    );
  }

  /** @missingRailsCall prepend — PERMANENT */
  human(rule: RegExp | string, replacement: string): void {
    this.humans.unshift({ rule, replacement });
  }

  clear(
    scope: "all" | "plurals" | "singulars" | "uncountables" | "humans" | "acronyms" = "all",
  ): void {
    if (scope === "all") {
      this.plurals = [];
      this.singulars = [];
      this.uncountables = new Uncountables();
      this.humans = [];
      this.acronyms = new Map();
      this.defineAcronymRegexPatterns();
    } else if (scope === "plurals") {
      this.plurals = [];
    } else if (scope === "singulars") {
      this.singulars = [];
    } else if (scope === "uncountables") {
      this.uncountables = new Uncountables();
    } else if (scope === "humans") {
      this.humans = [];
    } else if (scope === "acronyms") {
      this.acronyms = new Map();
      this.defineAcronymRegexPatterns();
    }
  }
}

export function inflections(
  locale: string = "en",
  block?: (inflect: Inflections) => void,
): Inflections {
  if (block !== undefined) {
    const inflect = Inflections.instance(locale);
    block(inflect);
    return inflect;
  } else {
    return Inflections.instanceOrFallback(locale);
  }
}

export function loadDefaults(inflect: Inflections): void {
  inflect.plural(/$/, "s");
  inflect.plural(/s$/i, "s");
  inflect.plural(/^(ax|test)is$/i, "$1es");
  inflect.plural(/(octop|vir)us$/i, "$1i");
  inflect.plural(/(octop|vir)i$/i, "$1i");
  inflect.plural(/(alias|status)$/i, "$1es");
  inflect.plural(/(bu|mis|gas)s$/i, "$1ses");
  inflect.plural(/(buffal|tomat)o$/i, "$1oes");
  inflect.plural(/([ti])um$/i, "$1a");
  inflect.plural(/([ti])a$/i, "$1a");
  inflect.plural(/sis$/i, "ses");
  inflect.plural(/(?:([^f])fe|([lr])f)$/i, "$1$2ves");
  inflect.plural(/(hive)$/i, "$1s");
  inflect.plural(/([^aeiouy]|qu)y$/i, "$1ies");
  inflect.plural(/(x|ch|ss|sh)$/i, "$1es");
  inflect.plural(/(matr|vert|ind)(?:ix|ex)$/i, "$1ices");
  inflect.plural(/^(m|l)ouse$/i, "$1ice");
  inflect.plural(/^(m|l)ice$/i, "$1ice");
  inflect.plural(/^(ox)$/i, "$1en");
  inflect.plural(/^(oxen)$/i, "$1");
  inflect.plural(/(quiz)$/i, "$1zes");

  inflect.singular(/s$/i, "");
  inflect.singular(/(ss)$/i, "$1");
  inflect.singular(/(n)ews$/i, "$1ews");
  inflect.singular(/([ti])a$/i, "$1um");
  inflect.singular(/((a)naly|(b)a|(d)iagno|(p)arenthe|(p)rogno|(s)ynop|(t)he)(sis|ses)$/i, "$1sis");
  inflect.singular(/(^analy)(sis|ses)$/i, "$1sis");
  inflect.singular(/([^f])ves$/i, "$1fe");
  inflect.singular(/(hive)s$/i, "$1");
  inflect.singular(/(tive)s$/i, "$1");
  inflect.singular(/([lr])ves$/i, "$1f");
  inflect.singular(/([^aeiouy]|qu)ies$/i, "$1y");
  inflect.singular(/(s)eries$/i, "$1eries");
  inflect.singular(/(m)ovies$/i, "$1ovie");
  inflect.singular(/(x|ch|ss|sh)es$/i, "$1");
  inflect.singular(/^(m|l)ice$/i, "$1ouse");
  inflect.singular(/(bus)(es)?$/i, "$1");
  inflect.singular(/(o)es$/i, "$1");
  inflect.singular(/(shoe)s$/i, "$1");
  inflect.singular(/(cris|test)(is|es)$/i, "$1is");
  inflect.singular(/^(a)x[ie]s$/i, "$1xis");
  inflect.singular(/(octop|vir)(us|i)$/i, "$1us");
  inflect.singular(/(alias|status)(es)?$/i, "$1");
  inflect.singular(/^(ox)en/i, "$1");
  inflect.singular(/(vert|ind)ices$/i, "$1ex");
  inflect.singular(/(matr)ices$/i, "$1ix");
  inflect.singular(/(quiz)zes$/i, "$1");
  inflect.singular(/(database)s$/i, "$1");

  inflect.irregular("person", "people");
  inflect.irregular("man", "men");
  inflect.irregular("child", "children");
  inflect.irregular("sex", "sexes");
  inflect.irregular("move", "moves");
  inflect.irregular("zombie", "zombies");

  inflect.uncountable(
    "equipment",
    "information",
    "rice",
    "money",
    "species",
    "series",
    "fish",
    "sheep",
    "jeans",
    "police",
  );
}

const defaultInflections = Inflections.instance("en");
loadDefaults(defaultInflections);

export { Inflections as Inflector };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Inflections, null, "ActiveSupport::Inflector::Inflections"],
  [() => Uncountables, null, "ActiveSupport::Inflector::Inflections::Uncountables"],
]);

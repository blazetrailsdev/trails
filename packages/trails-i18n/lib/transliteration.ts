import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";

export class Ukrainian {
  private static _preMatch: string | null = null;
  private static _postMatch: string | null = null;
  private static _downcasedRegexp?: RegExp;
  private static _letterRegexp?: RegExp;
  private static _straightLookup?: Readonly<Record<string, string>>;

  static rule(): (string: string | null | undefined) => string {
    return (string) => {
      if (string == null) return "";

      return string.replace(/[^\n]/gu, (char, offset: number) => {
        this._preMatch = string.slice(0, offset);
        this._postMatch = string.slice(offset + char.length);

        switch (char) {
          case "Ж":
            return this.lookaheadUpcase("ZH");
          case "Х":
            return this.lookaheadUpcase("KH");
          case "Ц":
            return this.lookaheadUpcase("TS");
          case "Ч":
            return this.lookaheadUpcase("CH");
          case "Ш":
            return this.lookaheadUpcase("SH");
          case "Щ":
            return this.lookaheadUpcase("SHCH");
          case "г":
            return /[зЗ]/.test(this.behind() ?? "") ? "gh" : "h";
          case "Г":
            return /[зЗ]/.test(this.behind() ?? "") ? this.lookaheadUpcase("GH") : "H";
          case "є":
            return this.isLetter(this.behind()) ? "ie" : "ye";
          case "Є":
            return this.isLetter(this.behind())
              ? this.lookaheadUpcase("IE")
              : this.lookaheadUpcase("YE");
          case "ї":
            return this.isLetter(this.behind()) ? "i" : "yi";
          case "Ї":
            return this.isLetter(this.behind()) ? "I" : this.lookaheadUpcase("YI");
          case "й":
            return this.isLetter(this.behind()) ? "i" : "y";
          case "Й":
            return this.isLetter(this.behind()) ? "I" : "Y";
          case "ю":
            return this.isLetter(this.behind()) ? "iu" : "yu";
          case "Ю":
            return this.isLetter(this.behind())
              ? this.lookaheadUpcase("IU")
              : this.lookaheadUpcase("YU");
          case "я":
            return this.isLetter(this.behind()) ? "ia" : "ya";
          case "Я":
            return this.isLetter(this.behind())
              ? this.lookaheadUpcase("IA")
              : this.lookaheadUpcase("YA");
          case "'":
            return this.isLetter(this.behind()) && this.isLetter(this.ahead()) ? "" : "'";
          default:
            return this.straightLookup()[char] ?? char;
        }
      });
    };
  }

  private static behind(): string | null {
    return this._preMatch != null ? ([...this._preMatch].at(-1) ?? null) : null;
  }

  private static ahead(): string | null {
    return this._postMatch != null ? ([...this._postMatch][0] ?? null) : null;
  }

  private static isDowncased(symbol: string | null): boolean {
    return symbol != null && this.downcasedRegexp().test(symbol);
  }

  private static downcasedRegexp(): RegExp {
    return (this._downcasedRegexp ??= /[а-яґєії]/);
  }

  private static isLetter(symbol: string | null): boolean {
    return symbol != null && this.letterRegexp().test(symbol);
  }

  private static letterRegexp(): RegExp {
    return (this._letterRegexp ??= /[а-яґєіїА-ЯҐЄІЇ'’]/);
  }

  private static lookaheadUpcase(word: string): string {
    return this.isDowncased(this.ahead()) ? capitalize(word, []) : word.toUpperCase();
  }

  private static straightLookup(): Readonly<Record<string, string>> {
    return (this._straightLookup ??= {
      а: "a",
      б: "b",
      в: "v",
      ґ: "g",
      д: "d",
      е: "e",
      ж: "zh",
      з: "z",
      и: "y",
      і: "i",
      к: "k",
      л: "l",
      м: "m",
      н: "n",
      о: "o",
      п: "p",
      р: "r",
      с: "s",
      т: "t",
      у: "u",
      ф: "f",
      х: "kh",
      ц: "ts",
      ч: "ch",
      ш: "sh",
      щ: "shch",
      ь: "",
      "’": "",
      А: "A",
      Б: "B",
      В: "V",
      Ґ: "G",
      Д: "D",
      Е: "E",
      З: "Z",
      И: "Y",
      І: "I",
      К: "K",
      Л: "L",
      М: "M",
      Н: "N",
      О: "O",
      П: "P",
      Р: "R",
      С: "S",
      Т: "T",
      У: "U",
      Ф: "F",
      Ь: "",
    });
  }
}

export class Russian {
  private static _upper?: Readonly<Record<string, string>>;
  private static _lower?: Readonly<Record<string, string>>;
  private static _upperMulti?: Readonly<Record<string, string>>;
  private static _lowerMulti?: Readonly<Record<string, string>>;
  private static _multiKeys?: readonly string[];

  static rule(): (string: string | null | undefined) => string {
    return (string) => {
      if (string == null) return "";

      const chars =
        string.match(new RegExp(`${this.multiKeys().join("|")}|\\w|[^\\n]`, "gu")) ?? [];

      let result = "";

      chars.forEach((char, index) => {
        if (Object.hasOwn(this.upper(), char) && Object.hasOwn(this.lower(), chars[index + 1])) {
          result += capitalize(this.upper()[char].toLowerCase(), []);
        } else if (Object.hasOwn(this.upper(), char)) {
          result += this.upper()[char];
        } else if (Object.hasOwn(this.lower(), char)) {
          result += this.lower()[char];
        } else {
          result += char;
        }
      });

      return result;
    };
  }

  private static upper(): Readonly<Record<string, string>> {
    if (this._upper === undefined) {
      const upperSingle = {
        Ґ: "G",
        Ё: "YO",
        Є: "E",
        Ї: "YI",
        І: "I",
        А: "A",
        Б: "B",
        В: "V",
        Г: "G",
        Д: "D",
        Е: "E",
        Ж: "ZH",
        З: "Z",
        И: "I",
        Й: "Y",
        К: "K",
        Л: "L",
        М: "M",
        Н: "N",
        О: "O",
        П: "P",
        Р: "R",
        С: "S",
        Т: "T",
        У: "U",
        Ф: "F",
        Х: "H",
        Ц: "TS",
        Ч: "CH",
        Ш: "SH",
        Щ: "SCH",
        Ъ: "'",
        Ы: "Y",
        Ь: "",
        Э: "E",
        Ю: "YU",
        Я: "YA",
      };

      this._upper = Object.freeze({ ...upperSingle, ...this.upperMulti() });
    }
    return this._upper;
  }

  private static lower(): Readonly<Record<string, string>> {
    if (this._lower === undefined) {
      const lowerSingle = {
        і: "i",
        ґ: "g",
        ё: "yo",
        "№": "#",
        є: "e",
        ї: "yi",
        а: "a",
        б: "b",
        в: "v",
        г: "g",
        д: "d",
        е: "e",
        ж: "zh",
        з: "z",
        и: "i",
        й: "y",
        к: "k",
        л: "l",
        м: "m",
        н: "n",
        о: "o",
        п: "p",
        р: "r",
        с: "s",
        т: "t",
        у: "u",
        ф: "f",
        х: "h",
        ц: "ts",
        ч: "ch",
        ш: "sh",
        щ: "sch",
        ъ: "'",
        ы: "y",
        ь: "",
        э: "e",
        ю: "yu",
        я: "ya",
      };

      this._lower = Object.freeze({ ...lowerSingle, ...this.lowerMulti() });
    }
    return this._lower;
  }

  private static upperMulti(): Readonly<Record<string, string>> {
    return (this._upperMulti ??= { ЬЕ: "IE", ЬЁ: "IE" });
  }

  private static lowerMulti(): Readonly<Record<string, string>> {
    return (this._lowerMulti ??= { ье: "ie", ьё: "ie" });
  }

  private static multiKeys(): readonly string[] {
    return (this._multiKeys ??= Object.freeze(
      sortBy(
        Object.keys({ ...this.lowerMulti(), ...this.upperMulti() }),
        (s) => s.length,
      ).reverse(),
    ));
  }
}

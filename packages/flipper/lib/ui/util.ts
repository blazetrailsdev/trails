import { Utils } from "@blazetrails/rack";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Typecast } from "../typecast.js";

const NON_WHITESPACE_REGEXP = /[^ \t\r\n\f\v\u3000]/;

export class Util {
  static readonly NON_WHITESPACE_REGEXP = NON_WHITESPACE_REGEXP;

  static escape(str: string): string {
    return Utils.escape(str);
  }

  static unescape(str: string): string {
    return Utils.unescape(str);
  }

  static normalizeFeatureName(str: unknown): string {
    return Typecast.toFeatureName(str);
  }

  static isBlank(str: unknown): boolean {
    return !NON_WHITESPACE_REGEXP.test(rbObjAsString(str));
  }

  static isPresent(str: unknown): boolean {
    return !this.isBlank(str);
  }

  static truncate(str: string, { length = 30 }: { length?: number } = {}): string {
    const chars = [...str];
    if (chars.length > length) {
      return chars.slice(0, length + 1).join("");
    } else {
      return str;
    }
  }

  static pluralize(count: number, singular: string, plural: string): string {
    if (count === 1) {
      return `${count} ${singular}`;
    } else {
      return `${count} ${plural}`;
    }
  }

  static toSentence(
    array: readonly string[],
    options: {
      wordsConnector?: string;
      twoWordsConnector?: string;
      lastWordConnector?: string;
    } = {},
  ): string {
    const defaultConnectors = {
      wordsConnector: ", ",
      twoWordsConnector: " and ",
      lastWordConnector: ", and ",
    };
    options = Object.assign(defaultConnectors, options);

    switch (array.length) {
      case 0:
        return "";
      case 1:
        return `${array[0]}`;
      case 2:
        return `${array[0]}${options.twoWordsConnector}${array[1]}`;
      default:
        return `${array.slice(0, -1).join(options.wordsConnector)}${options.lastWordConnector}${array.at(-1)}`;
    }
  }
}

import { deprecator } from "../deprecator.js";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { URI } from "@blazetrails/ruby-compat/uri/common";

const DEFAULT_SEP = /& */;
const COMMON_SEP: Record<string, RegExp> = Object.assign(Object.create(null), {
  ";": /; */,
  ";,": /[;,] */,
  "&": /& */,
  "&;": /[&;] */,
});

export type QueryPair = [string, string | null];

export class QueryParser {
  /** @internal */
  static _strictQueryStringSeparator: boolean | null | undefined;

  static get strictQueryStringSeparator(): boolean | null | undefined {
    deprecator().warn(
      "The `strict_query_string_separator` configuration is deprecated have no effect and will be removed in Rails 8.2.\n",
    );
    return this._strictQueryStringSeparator;
  }

  static set strictQueryStringSeparator(value: boolean | null | undefined) {
    deprecator().warn(
      "The `strict_query_string_separator` configuration is deprecated have no effect and will be removed in Rails 8.2.\n",
    );
    this._strictQueryStringSeparator = value;
  }

  static eachPair(s: string | null | undefined, separator?: string | null): Enumerator<QueryPair>;
  static eachPair(
    s: string | null | undefined,
    separator: string | null | undefined,
    block: (k: string, v: string | null) => void,
  ): null;
  static eachPair(
    s: string | null | undefined,
    separator: string | null = null,
    block?: (k: string, v: string | null) => void,
  ): Enumerator<QueryPair> | null {
    if (!block) return toEnum(this, "eachPair", s, separator);

    s ??= "";

    let splitter: RegExp;
    if (separator) {
      splitter = COMMON_SEP[separator] ?? new RegExp(`[${escapeChars(separator)}] *`);
    } else {
      splitter = DEFAULT_SEP;
    }

    for (const part of s.split(splitter)) {
      if (part === "") continue;

      const eq = part.indexOf("=");
      let k: string;
      let v: string | null;
      if (eq === -1) {
        k = part;
        v = null;
      } else {
        k = part.slice(0, eq);
        v = part.slice(eq + 1);
      }

      k = URI.decodeWwwFormComponent(k);
      if (v !== null) v = URI.decodeWwwFormComponent(v);

      block(k, v);
    }

    return null;
  }
}

function escapeChars(s: string): string {
  return s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}

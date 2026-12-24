import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "../config.js";
import { RESTRICTED } from "./restricted.js";

declare module "../config.js" {
  namespace Config {
    let BASIC: typeof import("./basic.js").BASIC;
  }
}

export const BASIC: {
  readonly elements: readonly string[];
  readonly attributes: Readonly<Record<string, readonly string[]>>;
  readonly addAttributes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly protocols: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
} = Config.freezeConfig({
  // prettier-ignore
  elements: RESTRICTED.elements.concat([
    "a", "abbr", "blockquote", "br", "cite", "code", "dd", "dfn", "dl", "dt", "kbd", "li", "mark",
    "ol", "p", "pre", "q", "s", "samp", "small", "strike", "sub", "sup", "time", "ul", "var",
  ]),

  attributes: {
    a: ["href"],
    abbr: ["title"],
    blockquote: ["cite"],
    dfn: ["title"],
    q: ["cite"],
    time: ["datetime", "pubdate"],
  },

  addAttributes: {
    a: { rel: "nofollow" },
  },

  protocols: {
    a: { href: ["ftp", "http", "https", "mailto", ":relative"] },
    blockquote: { cite: ["http", "https", ":relative"] },
    q: { cite: ["http", "https", ":relative"] },
  },
});
constSet(Config, "BASIC", BASIC);

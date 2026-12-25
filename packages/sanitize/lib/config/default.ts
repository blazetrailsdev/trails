import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "../config.js";

declare module "../config.js" {
  namespace Config {
    let DEFAULT: typeof import("./default.js").DEFAULT;
  }
}

export const DEFAULT: {
  readonly addAttributes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly allowComments: boolean;
  readonly allowDoctype: boolean;
  readonly attributes: Readonly<Record<string, readonly string[]>>;
  readonly css: {
    readonly allowComments: boolean;
    readonly allowHacks: boolean;
    readonly atRules: readonly string[];
    readonly atRulesWithProperties: readonly string[];
    readonly atRulesWithStyles: readonly string[];
    readonly properties: readonly string[];
    readonly protocols: readonly string[];
  };
  readonly elements: readonly string[];
  readonly parserOptions: Readonly<Record<string, unknown>>;
  readonly protocols: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  readonly removeContents: readonly string[];
  readonly transformers: readonly unknown[];
  readonly whitespaceElements: Readonly<
    Record<string, { readonly before: string; readonly after: string }>
  >;
} = Config.freezeConfig({
  addAttributes: {},

  allowComments: false,

  allowDoctype: false,

  attributes: {},

  css: {
    allowComments: false,

    allowHacks: false,

    atRules: [],

    atRulesWithProperties: [],

    atRulesWithStyles: [],

    properties: [],

    protocols: [],
  },

  elements: [],

  parserOptions: {},

  protocols: {},

  // prettier-ignore
  removeContents: [
    "iframe", "math", "noembed", "noframes", "noscript", "plaintext", "script", "style", "svg",
    "xmp",
  ],

  transformers: [],

  whitespaceElements: {
    address: { before: " ", after: " " },
    article: { before: " ", after: " " },
    aside: { before: " ", after: " " },
    blockquote: { before: " ", after: " " },
    br: { before: " ", after: " " },
    dd: { before: " ", after: " " },
    div: { before: " ", after: " " },
    dl: { before: " ", after: " " },
    dt: { before: " ", after: " " },
    footer: { before: " ", after: " " },
    h1: { before: " ", after: " " },
    h2: { before: " ", after: " " },
    h3: { before: " ", after: " " },
    h4: { before: " ", after: " " },
    h5: { before: " ", after: " " },
    h6: { before: " ", after: " " },
    header: { before: " ", after: " " },
    hgroup: { before: " ", after: " " },
    hr: { before: " ", after: " " },
    li: { before: " ", after: " " },
    nav: { before: " ", after: " " },
    ol: { before: " ", after: " " },
    p: { before: " ", after: " " },
    pre: { before: " ", after: " " },
    section: { before: " ", after: " " },
    ul: { before: " ", after: " " },
  },
});
constSet(Config, "DEFAULT", DEFAULT);

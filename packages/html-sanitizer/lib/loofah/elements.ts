import { MetaHelpers } from "./metahelpers.js";

const STRICT_BLOCK_LEVEL_HTML4 = new Set([
  "address",
  "blockquote",
  "center",
  "dir",
  "div",
  "dl",
  "fieldset",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "isindex",
  "menu",
  "noframes",
  "noscript",
  "ol",
  "p",
  "pre",
  "table",
  "ul",
]);

const STRICT_BLOCK_LEVEL_HTML5 = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "canvas",
  "dd",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "li",
  "main",
  "nav",
  "noscript",
  "ol",
  "output",
  "p",
  "pre",
  "section",
  "table",
  "tfoot",
  "ul",
  "video",
]);

const LOOSE_BLOCK_LEVEL = new Set([
  "dd",
  "dt",
  "frameset",
  "li",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
]);

const INLINE_LINE_BREAK = new Set(["br"]);

const STRICT_BLOCK_LEVEL = new Set([...STRICT_BLOCK_LEVEL_HTML4, ...STRICT_BLOCK_LEVEL_HTML5]);
const BLOCK_LEVEL = new Set([...STRICT_BLOCK_LEVEL, ...LOOSE_BLOCK_LEVEL]);
const LINEBREAKERS = new Set([...BLOCK_LEVEL, ...INLINE_LINE_BREAK]);

export const Elements = {
  STRICT_BLOCK_LEVEL_HTML4,
  STRICT_BLOCK_LEVEL_HTML5,
  LOOSE_BLOCK_LEVEL,
  INLINE_LINE_BREAK,
  STRICT_BLOCK_LEVEL,
  BLOCK_LEVEL,
  LINEBREAKERS,
};

MetaHelpers.addDowncasedSetMembersToAllSetConstants(Elements);

import { SafeBuffer, htmlSafe } from "../string/output-safety.js";
import { binaryString } from "@blazetrails/ruby-compat/io";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjAsString, TopLevel } from "@blazetrails/ruby-compat/object";
import { StringScanner } from "@blazetrails/ruby-compat/string-scanner";
import { rbStrByteslice, rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { TSE } from "@blazetrails/ruby-compat/tse";
import { Unicode } from "../../multibyte/unicode.js";

const HTML_ESCAPE: Record<string, string> = {
  "&": "&amp;",
  ">": "&gt;",
  "<": "&lt;",
  '"': "&quot;",
  "'": "&#39;",
};

const HTML_ESCAPE_PATTERN = /[&<>"']/g;

const HTML_ESCAPE_ONCE_REGEXP = /["><']|&(?!([a-zA-Z]+|(#\d+)|(#[xX][\dA-Fa-f]+));)/g;

export function unwrappedHtmlEscape(s: unknown): string | SafeBuffer {
  if (s instanceof SafeBuffer && s.htmlSafe) return s;
  const str = rbObjAsString(s);
  /** @inventedArm binaryString — PERMANENT */
  const text = typeof str === "string" ? str : binaryString(str);
  return Unicode.tidyBytes(text).replace(HTML_ESCAPE_PATTERN, (c) => HTML_ESCAPE[c]);
}

export function htmlEscape(s: unknown): SafeBuffer {
  const escaped = unwrappedHtmlEscape(s);
  return escaped instanceof SafeBuffer ? escaped : htmlSafe(escaped);
}

export const h = htmlEscape;

/**
 * `ERB::Util.url_encode` (`vendor/ruby/v3.3.11/lib/erb/util.rb:57`), which is
 * `CGI.escapeURIComponent(s.to_s)` (`vendor/ruby/v3.3.11/lib/cgi/util.rb:41-48`):
 * every run of bytes outside `[a-zA-Z0-9_.\-~]` becomes upper-case `%XX`.
 *
 * @noRailsEquivalent PERMANENT
 */
export function urlEncode(s: unknown): string {
  return String(s ?? "").replace(/[^a-zA-Z0-9_.\-~]+/g, (m) =>
    Array.from(
      new TextEncoder().encode(m),
      (b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`,
    ).join(""),
  );
}

/* eslint-disable no-misleading-character-class -- XML spec character ranges */
const TAG_NAME_START_CODEPOINTS =
  "@:A-Z_a-z\\xC0-\\xD6\\xD8-\\xF6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}";
const INVALID_TAG_NAME_START_REGEXP = new RegExp(`[^${TAG_NAME_START_CODEPOINTS}]`, "gu");
const TAG_NAME_FOLLOWING_CODEPOINTS = `${TAG_NAME_START_CODEPOINTS}\\-.0-9\\xB7\\u0300-\\u036F\\u203F-\\u2040`;
const INVALID_TAG_NAME_FOLLOWING_REGEXP = new RegExp(`[^${TAG_NAME_FOLLOWING_CODEPOINTS}]`, "gu");
const SAFE_XML_TAG_NAME_REGEXP = new RegExp(
  `^[${TAG_NAME_START_CODEPOINTS}][${TAG_NAME_FOLLOWING_CODEPOINTS}]*$`,
  "u",
);
/* eslint-enable no-misleading-character-class */
const TAG_NAME_REPLACEMENT_CHAR = "_";

export function htmlEscapeOnce(s: unknown): SafeBuffer {
  const str = rbObjAsString(s);
  /** @inventedArm binaryString — PERMANENT */
  const text = typeof str === "string" ? str : binaryString(str);
  return htmlSafe(
    Unicode.tidyBytes(text).replace(HTML_ESCAPE_ONCE_REGEXP, (c) =>
      c === "&" ? "&amp;" : HTML_ESCAPE[c],
    ),
  );
}

export function jsonEscape(s: unknown): string | SafeBuffer {
  let result = String(s ?? "");
  result = result.replace(/>/g, "\\u003e");
  result = result.replace(/</g, "\\u003c");
  result = result.replace(/&/g, "\\u0026");
  result = result.replace(/\u2028/g, "\\u2028");
  result = result.replace(/\u2029/g, "\\u2029");
  return s instanceof SafeBuffer && s.htmlSafe ? htmlSafe(result) : result;
}

export function xmlNameEscape(name: unknown): string {
  const s = String(name ?? "");
  if (s.trim() === "") return "";
  if (SAFE_XML_TAG_NAME_REGEXP.test(s)) return s;

  const codePoints = [...s];
  const startingChar = codePoints[0].replace(
    INVALID_TAG_NAME_START_REGEXP,
    TAG_NAME_REPLACEMENT_CHAR,
  );

  if (codePoints.length === 1) return startingChar;

  const followingChars = codePoints
    .slice(1)
    .join("")
    .replace(INVALID_TAG_NAME_FOLLOWING_REGEXP, TAG_NAME_REPLACEMENT_CHAR);

  return startingChar + followingChars;
}

const START_RE = /<%(?:={1,2}|-|#|%)?/s;
const FINISH_RE = /(?:[-=])?%>/s;
const START_OR_FINISH_RE = new RegExp(`(?:${START_RE.source}|${FINISH_RE.source})`, "s");
const CODE_RE = new RegExp(`.*?(?=(?:${FINISH_RE.source})|$)`, "s");

export function tokenize(source: string): [string, string][] {
  const scanner = new StringScanner(source.replace(/\r\n$|[\r\n]$/, ""));
  const tokens: [string, string][] = [];

  while (!scanner.isEos()) {
    const pos = scanner.pos;
    scanner.scanUntil(START_OR_FINISH_RE);
    if (scanner.matched() === null)
      // @nie disposition=TODO
      throw new NotImplementedError();
    const len = scanner.pos - rbStrBytesize(scanner.matched()!) - pos;

    if (START_RE.test(scanner.matched()!)) {
      if (len > 0) tokens.push([":TEXT", rbStrByteslice(scanner.string, pos, len)!]);
      tokens.push([":OPEN", scanner.matched()!]);
      if (scanner.scan(CODE_RE) !== null) {
        if (scanner.matched()!.length !== 0) tokens.push([":CODE", scanner.matched()!]);
        if (!scanner.isEos()) tokens.push([":CLOSE", scanner.scan(FINISH_RE)!]);
      } else {
        // @nie disposition=TODO
        throw new NotImplementedError();
      }
    } else if (FINISH_RE.test(scanner.matched()!)) {
      if (len > 0) tokens.push([":CODE", rbStrByteslice(scanner.string, pos, len)!]);
      tokens.push([":CLOSE", scanner.matched()!]);
    } else {
      // @nie disposition=TODO
      throw new NotImplementedError(scanner.matched()!);
    }

    if (
      !scanner.isEos() &&
      scanner.isExist(START_RE) == null &&
      scanner.isExist(FINISH_RE) == null
    ) {
      tokens.push([":TEXT", scanner.rest()]);
      scanner.terminate();
    }
  }

  return tokens;
}

export const Util = {
  htmlEscape,
  h,
  urlEncode,
  unwrappedHtmlEscape,
  htmlEscapeOnce,
  jsonEscape,
  xmlNameEscape,
};

TopLevel.TSE = TSE;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    TSE?: typeof TSE;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Util, null, "TSE::Util"]]);

import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  Parser,
  Token,
  TokenizerMode,
  defaultTreeAdapter,
  html,
  type DefaultTreeAdapterMap,
  type ErrorCodes,
  type ParserError,
} from "parse5";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbBuiltinClassName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { HTML5, Nokogiri, XML } from "./namespaces.js";
import { SyntaxError } from "./xml/syntax-error.js";

import { type Document, nokoXmlDocumentWrap } from "./html5/document.js";
import type { DocumentFragment } from "./html5/document-fragment.js";
import type { Node } from "./html5/node.js";
import type { Namespace } from "./xml/namespace.js";

export const DEFAULT_MAX_ATTRIBUTES = 400;

export const DEFAULT_MAX_ERRORS = 0;

export const DEFAULT_MAX_TREE_DEPTH = 400;

function lookupNamespace(node: Node, requireKnownNs: boolean): html.NS | null {
  const ns = node.namespace;
  if (ns == null) return html.NS.HTML;
  const href = ns.href;
  if (href === "http://www.w3.org/1999/xhtml") return html.NS.HTML;
  if (href === "http://www.w3.org/1998/Math/MathML") return html.NS.MATHML;
  if (href === "http://www.w3.org/2000/svg") return html.NS.SVG;
  if (requireKnownNs) throw new ArgumentError(`Unexpected namespace URI "${href}"`);
  return null;
}

type Parse5Element = DefaultTreeAdapterMap["element"] & { nsDef?: Namespace[]; ns?: Namespace };

function lookupOrAddNs(
  doc: Document,
  root: Parse5Element,
  href: string,
  prefix: string,
): Namespace {
  const ns =
    prefix === "xml"
      ? new XML.Namespace({ prefix, href }, doc)
      : new HTML5.Node(root, doc).namespaceScopes.find((n) => n.prefix === prefix);
  if (ns) {
    return ns;
  }
  const xmlNewNs = new XML.Namespace({ owner: root, prefix, href }, doc);
  (root.nsDef ??= []).push(xmlNewNs);
  return xmlNewNs;
}

/** @internal */
export function buildTree(doc: Document, xmlOutputNode: DefaultTreeAdapterMap["parentNode"]): void {
  const walk = (node: DefaultTreeAdapterMap["parentNode"], xmlRoot: Parse5Element | null): void => {
    for (const gumboChild of defaultTreeAdapter.getChildNodes(node)) {
      if (!defaultTreeAdapter.isElementNode(gumboChild)) continue;
      const xmlChild = gumboChild as Parse5Element;
      const root = node === xmlOutputNode ? xmlChild : (xmlRoot ?? xmlChild);
      let ns: Namespace | null = null;
      switch (xmlChild.namespaceURI) {
        case html.NS.SVG:
          ns = lookupOrAddNs(doc, root, "http://www.w3.org/2000/svg", "svg");
          break;
        case html.NS.MATHML:
          ns = lookupOrAddNs(doc, root, "http://www.w3.org/1998/Math/MathML", "math");
          break;
      }
      if (ns != null) {
        xmlChild.ns = ns;
      }
      for (const attr of xmlChild.attrs) {
        switch (attr.namespace) {
          case html.NS.XLINK:
            lookupOrAddNs(doc, root, "http://www.w3.org/1999/xlink", "xlink");
            break;
          case html.NS.XML:
            lookupOrAddNs(doc, root, "http://www.w3.org/XML/1998/namespace", "xml");
            break;
          case html.NS.XMLNS:
            lookupOrAddNs(doc, root, "http://www.w3.org/2000/xmlns/", "xmlns");
            break;
        }
      }
      walk(
        "content" in xmlChild
          ? (xmlChild.content as DefaultTreeAdapterMap["parentNode"])
          : xmlChild,
        root,
      );
    }
  };
  walk(xmlOutputNode, null);
}

type GumboError = {
  code: string;
  offset: number;
  line: number;
  column: number;
  parser: {
    inputType: Token.TokenType;
    inputName: string | null;
    tagStack: string[];
    initial: boolean;
  } | null;
};

const TOKENIZER_MESSAGES: Record<string, string> = {
  "cdata-in-html-content": "CDATA section outside foreign (SVG or MathML) content.",
  "end-tag-with-attributes": "End tag contains attributes.",
  "duplicate-attribute": "Tag contains multiple attributes with the same name.",
  "end-tag-with-trailing-solidus": "End tag ends with '/>', use '>'.",
  "eof-before-tag-name": "End of input where a tag name is expected.",
  "eof-in-cdata": "End of input in CDATA section.",
  "eof-in-comment": "End of input in comment.",
  "eof-in-doctype": "End of input in DOCTYPE.",
  "eof-in-script-html-comment-like-text":
    "End of input in text that resembles an HTML comment inside script element content.",
  "eof-in-tag": "End of input in tag.",
  "incorrectly-closed-comment": "Comment closed incorrectly by '--!>', use '-->'.",
  "incorrectly-opened-comment":
    "Comment, DOCTYPE, or CDATA opened incorrectly, use '<!--', '<!DOCTYPE', or '<![CDATA['.",
  "invalid-character-sequence-after-doctype-name":
    "Invalid character sequence after DOCTYPE name, expected 'PUBLIC', 'SYSTEM', or '>'.",
  "missing-attribute-value": "Missing attribute value.",
  "missing-doctype-name": "Missing DOCTYPE name.",
  "missing-doctype-public-identifier": "Missing DOCTYPE public identifier.",
  "missing-doctype-system-identifier": "Missing DOCTYPE system identifier.",
  "missing-end-tag-name": "Missing end tag name.",
  "missing-quote-before-doctype-public-identifier":
    "Missing quote before DOCTYPE public identifier.",
  "missing-quote-before-doctype-system-identifier":
    "Missing quote before DOCTYPE system identifier.",
  "missing-whitespace-after-doctype-public-keyword": "Missing whitespace after 'PUBLIC' keyword.",
  "missing-whitespace-after-doctype-system-keyword": "Missing whitespace after 'SYSTEM' keyword.",
  "missing-whitespace-before-doctype-name":
    "Missing whitespace between 'DOCTYPE' keyword and DOCTYPE name.",
  "missing-whitespace-between-attributes": "Missing whitespace between attributes.",
  "missing-whitespace-between-doctype-public-and-system-identifiers":
    "Missing whitespace between DOCTYPE public and system identifiers.",
  "nested-comment": "Nested comment.",
  "non-void-html-element-start-tag-with-trailing-solidus":
    "Start tag of nonvoid HTML element ends with '/>', use '>'.",
  "unexpected-character-after-doctype-system-identifier":
    "Unexpected character after DOCTYPE system identifier.",
  "unexpected-equals-sign-before-attribute-name": "Unexpected '=' before an attribute name.",
  "unexpected-null-character": "Input contains unexpected U+0000.",
  "unexpected-question-mark-instead-of-tag-name":
    "Unexpected '?' where start tag name is expected.",
  "unexpected-solidus-in-tag": "Unexpected '/' in tag.",
};

const CHARACTER_REFERENCE_ERRORS = [
  "absence-of-digits-in-numeric-character-reference",
  "character-reference-outside-unicode-range",
  "control-character-reference",
  "missing-semicolon-after-character-reference",
  "noncharacter-character-reference",
  "null-character-reference",
  "surrogate-character-reference",
  "unknown-named-character-reference",
];

function hex(codepoint: number, width = 4): string {
  return codepoint.toString(16).toUpperCase().padStart(width, "0");
}

function isTokenizerError(code: string): boolean {
  return (
    Object.hasOwn(TOKENIZER_MESSAGES, code) ||
    CHARACTER_REFERENCE_ERRORS.includes(code) ||
    [
      "abrupt-closing-of-empty-comment",
      "abrupt-doctype-public-identifier",
      "abrupt-doctype-system-identifier",
      "control-character-in-input-stream",
      "invalid-first-character-of-tag-name",
      "noncharacter-in-input-stream",
      "surrogate-in-input-stream",
      "unexpected-character-in-attribute-name",
      "unexpected-character-in-unquoted-attribute-value",
    ].includes(code)
  );
}

function handleTokenizerError(error: GumboError, input: string): string {
  const message = TOKENIZER_MESSAGES[error.code];
  if (message !== undefined) return message;
  const codepoint = input.codePointAt(error.offset) ?? 0;
  const amp = input.lastIndexOf("&", error.offset);
  const originalText = CHARACTER_REFERENCE_ERRORS.includes(error.code)
    ? input.slice(amp, error.offset)
    : "";
  const digits = /^&#[xX]?([0-9a-fA-F]*)/.exec(originalText);
  const reference = digits ? parseInt(digits[1] || "0", /^&#[xX]/.test(originalText) ? 16 : 10) : 0;
  switch (error.code) {
    case "abrupt-closing-of-empty-comment":
      return `Empty comment abruptly closed by '${input[error.offset - 1] === "-" ? "->" : ">"}', use '-->'.`;
    case "abrupt-doctype-public-identifier":
    case "abrupt-doctype-system-identifier": {
      const which = error.code === "abrupt-doctype-public-identifier" ? "public" : "system";
      const quote =
        input.lastIndexOf('"', error.offset) > input.lastIndexOf("'", error.offset)
          ? 'quotation mark (")'
          : "apostrophe (')";
      return `DOCTYPE ${which} identifier missing closing ${quote}.`;
    }
    case "absence-of-digits-in-numeric-character-reference":
      return `Numeric character reference '${originalText}' does not contain any ${/^&#[xX]/.test(originalText) ? "hexadecimal " : ""}digits.`;
    case "character-reference-outside-unicode-range":
      return `Numeric character reference '${originalText}' references a code point that is outside the valid Unicode range.`;
    case "control-character-in-input-stream":
      return `Input contains prohibited control code point U+${hex(codepoint)}.`;
    case "control-character-reference":
      return `Numeric character reference '${originalText}' references prohibited control code point U+${hex(reference)}.`;
    case "invalid-first-character-of-tag-name":
      return codepoint < 0x80 && codepoint >= 0x20 && codepoint !== 0x7f
        ? `Invalid first character of tag name '${String.fromCodePoint(codepoint)}'.`
        : `Invalid first code point of tag name U+${hex(codepoint)}.`;
    case "missing-semicolon-after-character-reference":
      return `Missing semicolon after character reference '${originalText}'.`;
    case "noncharacter-character-reference":
      return `Numeric character reference '${originalText}' references noncharacter U+${hex(reference)}.`;
    case "noncharacter-in-input-stream":
      return `Input contains noncharacter U+${hex(codepoint)}.`;
    case "null-character-reference":
      return `Numeric character reference '${originalText}' references U+0000.`;
    case "surrogate-character-reference":
      return `Numeric character reference '${originalText}' references surrogate U+${hex(reference, 0).padStart(4, " ")}.`;
    case "surrogate-in-input-stream":
      return `Input contains surrogate U+${hex(codepoint)}.`;
    case "unexpected-character-in-attribute-name":
      return `Unexpected character (${String.fromCodePoint(codepoint)}) in attribute name.`;
    case "unexpected-character-in-unquoted-attribute-value":
      return `Unexpected character (${String.fromCodePoint(codepoint)}) in unquoted attribute value.`;
    case "unknown-named-character-reference":
      return `Unknown named character reference '${originalText}'.`;
  }
  return error.code;
}

function printTagStack(tagStack: string[]): string {
  return ` Currently open tags: ${tagStack.join(", ")}.`;
}

function handleParserError(error: NonNullable<GumboError["parser"]>): string {
  if (error.initial && error.inputType !== Token.TokenType.DOCTYPE) {
    return "Expected a doctype token";
  }

  switch (error.inputType) {
    case Token.TokenType.DOCTYPE:
      return "This is not a legal doctype";
    case Token.TokenType.COMMENT:
      return "Comments aren't legal here";
    case Token.TokenType.WHITESPACE_CHARACTER:
    case Token.TokenType.CHARACTER:
      return "Character tokens aren't legal here";
    case Token.TokenType.NULL_CHARACTER:
      return "Null bytes are not allowed in HTML5";
    case Token.TokenType.EOF:
      if (error.initial) {
        return "You must provide a doctype";
      } else {
        return "Premature end of file." + printTagStack(error.tagStack);
      }
    case Token.TokenType.START_TAG:
    case Token.TokenType.END_TAG: {
      const which = error.inputType === Token.TokenType.START_TAG ? "Start" : "End";
      return (
        `${which} tag '${error.inputName}' isn't allowed here.` + printTagStack(error.tagStack)
      );
    }
  }
  return "";
}

function errorToString(error: GumboError, input: string): string {
  if (error.parser === null) return handleTokenizerError(error, input);
  else return handleParserError(error.parser);
}

function findPrevNewline(sourceText: string, errorLocation: number): number {
  let c = errorLocation;
  if (c !== 0 && (errorLocation === sourceText.length || sourceText[c] === "\n")) --c;
  while (c !== 0 && sourceText[c] !== "\n") --c;
  return c === 0 ? c : c + 1;
}

function findNextNewline(sourceText: string, errorLocation: number): number {
  let c = errorLocation;
  while (c !== sourceText.length && sourceText[c] !== "\n") ++c;
  return c;
}

function caretDiagnosticToString(error: GumboError, sourceText: string): string {
  let output = errorToString(error, sourceText);
  const errorText = Math.min(error.offset, sourceText.length);
  const lineStart = findPrevNewline(sourceText, errorText);
  const lineEnd = findNextNewline(sourceText, errorText);
  output += "\n" + sourceText.slice(lineStart, lineEnd) + "\n";
  if (error.column >= 2) output += " ".repeat(error.column - 1);
  return output + "^\n";
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
class GumboParser extends Parser<DefaultTreeAdapterMap> {
  errors: GumboError[] = [];
  maxErrors = -1;
  private errCount = 0;

  setLimits(maxAttributes: number, maxErrors: number): this {
    this.maxErrors = maxErrors;
    const tokenizer = this.tokenizer as unknown as {
      currentToken: { attrs: unknown[] };
      _leaveAttrName(): void;
    };
    const leaveAttrName = tokenizer._leaveAttrName;
    tokenizer._leaveAttrName = function (this: typeof tokenizer) {
      if (maxAttributes >= 0 && this.currentToken.attrs.length >= maxAttributes) {
        throw new ArgumentError("Attributes per element limit exceeded");
      }
      leaveAttrName.call(this);
    };
    return this;
  }

  addError(err: ParserError, token: Token.Token | null): void {
    this.errCount++;
    if (this.maxErrors >= 0 && this.errors.length >= this.maxErrors) return;
    const tokenizerError = isTokenizerError(err.code);
    const tag = token as Token.TagToken | null;
    this.errors.push({
      code: tokenizerError ? err.code : "generic-parser",
      offset: err.startOffset,
      line: err.startLine,
      column: err.startCol,
      parser:
        tokenizerError || token === null
          ? null
          : {
              inputType: token.type,
              inputName: tag!.tagName ?? null,
              tagStack: this.openElements.items
                .slice(0, this.openElements.stackTop + 1)
                .map((el) => defaultTreeAdapter.getTagName(el as DefaultTreeAdapterMap["element"])),
              initial: this.insertionMode === 0,
            },
    });
  }

  override _err(token: Token.Token, code: ErrorCodes): void {
    const loc = token.location ?? { startLine: 1, startCol: 1, startOffset: 0 };
    this.addError(
      {
        code,
        startLine: loc.startLine,
        startCol: loc.startCol,
        startOffset: loc.startOffset,
      } as ParserError,
      token,
    );
  }

  override onEndTag(token: Token.TagToken): void {
    const inBody = this.insertionMode === IN_BODY;
    const stackTop = this.openElements.stackTop;
    const current = this.openElements.current;
    const errCount = this.errCount;
    super.onEndTag(token);
    if (
      inBody &&
      this.insertionMode === IN_BODY &&
      this.errCount === errCount &&
      this.openElements.stackTop === stackTop &&
      this.openElements.current === current
    ) {
      this._err(token, "end-tag-without-matching-open-element" as ErrorCodes);
    }
  }
}

const IN_BODY = 6;

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-max-tree-depth-checks-open-elements
 */
function performParse(root: DefaultTreeAdapterMap["parentNode"], maxTreeDepth: number): void {
  const stack: [DefaultTreeAdapterMap["childNode"], number][] = [];
  const pushChildren = (parent: DefaultTreeAdapterMap["parentNode"], depth: number) => {
    const children = defaultTreeAdapter.getChildNodes(parent);
    for (let i = children.length - 1; i >= 0; i--) stack.push([children[i], depth]);
  };
  pushChildren(root, 1);
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    if (!defaultTreeAdapter.isElementNode(node)) continue;
    if (maxTreeDepth >= 0 && depth > maxTreeDepth) {
      throw new ArgumentError("Document tree depth limit exceeded");
    }
    pushChildren("content" in node ? node.content : node, depth + 1);
  }
}

function addErrors(
  errors: GumboError[],
  rdoc: { errors: SyntaxError[] },
  input: string,
  url: string | null,
): void {
  if (errors.length > 0) {
    const rerrors: SyntaxError[] = [];
    for (const err of errors) {
      const errStr = caretDiagnosticToString(err, input);
      rerrors.push(
        Object.assign(new SyntaxError(errStr), {
          domain: 1,
          code: 1,
          level: 2,
          file: url,
          line: err.line,
          str1: err.code,
          str2: null,
          str3: null,
          int1: 0,
          column: err.column,
        }),
      );
    }
    rdoc.errors = rerrors;
  }
}

export function parse(
  input: string,
  url: string | null,
  klass: typeof Document,
  options: {
    maxAttributes: number;
    maxErrors: number;
    maxTreeDepth: number;
    parseNoscriptContentAsText?: unknown;
  },
): Document {
  let parser: GumboParser | null = null;
  parser = new GumboParser({
    scriptingEnabled:
      options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false,
    onParseError: (err) => parser!.addError(err, null),
  }).setLimits(options.maxAttributes, options.maxErrors);
  parser.tokenizer.write(input, true);
  const output = parser.document;
  performParse(output, options.maxTreeDepth);
  const rdoc = nokoXmlDocumentWrap(klass, output);
  buildTree(rdoc, output);

  rdoc.url = url;
  rdoc.quirksMode = {
    [html.DOCUMENT_MODE.NO_QUIRKS]: HTML5.QuirksMode.NO_QUIRKS,
    [html.DOCUMENT_MODE.QUIRKS]: HTML5.QuirksMode.QUIRKS,
    [html.DOCUMENT_MODE.LIMITED_QUIRKS]: HTML5.QuirksMode.LIMITED_QUIRKS,
  }[defaultTreeAdapter.getDocumentMode(output)];
  addErrors(parser.errors, rdoc, input, url);
  return rdoc;
}

export function fragment(
  docFragment: DocumentFragment,
  tags: string,
  ctx: Node | string | null,
  options: {
    maxAttributes?: number;
    maxErrors?: number;
    maxTreeDepth?: number;
    parseNoscriptContentAsText?: unknown;
  } = {},
): void {
  let ctxTag: string;
  let ctxNs: html.NS;
  let encoding: string | null = null;
  let form = false;
  if (ctx === null) {
    ctxTag = "body";
    ctxNs = html.NS.HTML;
  } else if (typeof ctx === "string") {
    ctxTag = ctx;
    ctxNs = html.NS.HTML;
    const colon = ctxTag.indexOf(":");
    if (colon !== -1) {
      const prefix = ctxTag.slice(0, colon).toLowerCase();
      if (prefix === "svg") ctxNs = html.NS.SVG;
      else if (prefix === "html") ctxNs = html.NS.HTML;
      else if (prefix === "math") ctxNs = html.NS.MATHML;
      else throw new ArgumentError(`Invalid context namespace '${ctxTag.slice(0, colon)}'`);
      ctxTag = ctxTag.slice(colon + 1);
    } else if (ctxTag.toLowerCase() === "svg") {
      ctxNs = html.NS.SVG;
    } else if (ctxTag.toLowerCase() === "math") {
      ctxNs = html.NS.MATHML;
    }
    form = ctxNs === html.NS.HTML && ctxTag.toLowerCase() === "form";
  } else {
    const tagName: unknown = ctx.name;
    if (typeof tagName !== "string") {
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(tagName)} (expected String)`);
    }
    ctxTag = tagName;
    ctxNs = lookupNamespace(ctx, true)!;
    for (
      let node: Node | null = ctx;
      node != null;
      node = rbObjRespondTo(node, "parent") ? node.parent : null
    ) {
      if (!node.isElement()) continue;
      const elementName: unknown = node.name;
      if (typeof elementName !== "string") {
        throw new TypeError(
          `wrong argument type ${rbBuiltinClassName(elementName)} (expected String)`,
        );
      }
      if (
        elementName.length === 4 &&
        elementName.toLowerCase() === "form" &&
        lookupNamespace(node, false) === html.NS.HTML
      ) {
        form = true;
        break;
      }
    }
    if (
      ctxNs === html.NS.MATHML &&
      tagName.length === 14 &&
      ctxTag.toLowerCase() === "annotation-xml"
    ) {
      const enc = ctx.get("encoding");
      if (enc != null) encoding = enc;
    }
  }
  const ctxElement = defaultTreeAdapter.createElement(
    ctxTag,
    ctxNs,
    encoding === null ? [] : [{ name: "encoding", value: encoding }],
  );
  if (form) {
    defaultTreeAdapter.appendChild(
      defaultTreeAdapter.createElement("form", html.NS.HTML, []),
      ctxElement,
    );
  }

  const doc = docFragment.document;
  const docNode = doc._node as unknown as DefaultTreeAdapterMap["document"];
  const dtd = defaultTreeAdapter
    .getChildNodes(docNode)
    .find((node) => defaultTreeAdapter.isDocumentTypeNode(node));
  const docQuirksMode = doc.quirksMode;
  let quirksMode: number;
  if (ctx === null || typeof ctx === "string" || docQuirksMode == null) {
    quirksMode = HTML5.QuirksMode.NO_QUIRKS;
  } else if (dtd === undefined) {
    quirksMode = HTML5.QuirksMode.QUIRKS;
  } else {
    quirksMode = {
      [html.DOCUMENT_MODE.NO_QUIRKS]: HTML5.QuirksMode.NO_QUIRKS,
      [html.DOCUMENT_MODE.QUIRKS]: HTML5.QuirksMode.QUIRKS,
      [html.DOCUMENT_MODE.LIMITED_QUIRKS]: HTML5.QuirksMode.LIMITED_QUIRKS,
    }[defaultTreeAdapter.getDocumentMode(docNode)];
  }

  let parser: GumboParser | null = null;
  parser = (
    GumboParser.getFragmentParser<DefaultTreeAdapterMap>(ctxElement, {
      scriptingEnabled:
        options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false,
      onParseError: (err) => parser!.addError(err, null),
    }) as GumboParser
  ).setLimits(
    options.maxAttributes ?? DEFAULT_MAX_ATTRIBUTES,
    options.maxErrors ?? DEFAULT_MAX_ERRORS,
  );
  defaultTreeAdapter.setDocumentMode(
    parser.document,
    [html.DOCUMENT_MODE.NO_QUIRKS, html.DOCUMENT_MODE.QUIRKS, html.DOCUMENT_MODE.LIMITED_QUIRKS][
      quirksMode
    ],
  );
  if (
    ctxNs === html.NS.HTML &&
    ctxTag.toLowerCase() === "noscript" &&
    (options.parseNoscriptContentAsText == null || options.parseNoscriptContentAsText === false)
  ) {
    parser.tokenizer.state = TokenizerMode.DATA;
  }
  parser.tokenizer.write(tags, true);
  (docFragment as { _node: DefaultTreeAdapterMap["parentNode"] })._node = parser.getFragment();
  performParse(docFragment._node, options.maxTreeDepth ?? DEFAULT_MAX_TREE_DEPTH);

  buildTree(doc, docFragment._node);
  docFragment.quirksMode = quirksMode;
  addErrors(parser.errors, docFragment, tags, "#fragment");
}

export const Gumbo = {
  name: "Nokogiri::Gumbo",
  DEFAULT_MAX_ATTRIBUTES,
  DEFAULT_MAX_ERRORS,
  DEFAULT_MAX_TREE_DEPTH,
  parse,
  fragment,
};

(Nokogiri as { Gumbo?: typeof Gumbo }).Gumbo = Gumbo;

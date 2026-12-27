import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  Parser,
  Token,
  TokenizerMode,
  defaultTreeAdapter,
  foreignContent,
  html,
  type DefaultTreeAdapterMap,
  type ErrorCodes,
  type ParserError,
} from "parse5";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbBuiltinClassName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { HTML5, Nokogiri, XML } from "./namespaces.js";
import { SyntaxError } from "./xml/syntax-error.js";

import type { Document } from "./html5/document.js";
import { nokoXmlDocumentWrap } from "./xml/document.js";
import type { DocumentFragment } from "./html5/document-fragment.js";
import type { Node } from "./html5/node.js";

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

type GumboNode = DefaultTreeAdapterMap["node"];
type GumboParent = DefaultTreeAdapterMap["parentNode"];
type StartPos = { startLine: number };

const CDATA_NODE_NAME = "#cdata-section";

function isCdataNode(node: GumboNode): node is DefaultTreeAdapterMap["textNode"] {
  return (node.nodeName as string) === CDATA_NODE_NAME;
}

function newHtmlDoc(
  dtdName: string | null,
  system: string | null,
  publicId: string | null,
): number {
  const libxml = Nokogiri.LibXml2!;
  const doc = libxml.htmlNewDocNoDtD(null, null);
  if (dtdName !== null) libxml.xmlCreateIntSubset(doc, dtdName, publicId, system);
  return doc;
}

function lookupOrAddNs(doc: number, root: number, href: string, prefix: string): number {
  const libxml = Nokogiri.LibXml2!;
  const ns = libxml.xmlSearchNs(doc, root, prefix);
  if (ns) {
    return ns;
  }
  return libxml.xmlNewNs(root, href, prefix);
}

function setLine(node: number, line: number): void {
  if (line < 65535) {
    Nokogiri.LibXml2!.XmlNodeStruct.setLine(node, line);
  }
}

function appendProperty(
  node: number,
  ns: number,
  name: string,
  value: string | null,
  lastProp: number,
): number {
  const libxml = Nokogiri.LibXml2!;
  const { XmlTreeCommonStruct, XmlAttrStruct, XmlNodeStruct, XmlDocStruct } = libxml;
  const cur = libxml.malloc(XmlAttrStruct.size);
  if (!cur) {
    return 0;
  }
  libxml.heapU8().fill(0, cur, cur + XmlAttrStruct.size);
  XmlTreeCommonStruct.setType(cur, XML.Node.ATTRIBUTE_NODE);
  XmlTreeCommonStruct.setParent(cur, node);
  const doc = XmlTreeCommonStruct.doc(node);
  XmlTreeCommonStruct.setDoc(cur, doc);
  XmlAttrStruct.setNs(cur, ns);

  error: {
    const cName =
      doc && XmlDocStruct.dict(doc)
        ? libxml.xmlDictLookup(XmlDocStruct.dict(doc), name, -1)
        : libxml.xmlStrdup(name);
    XmlTreeCommonStruct.setName(cur, cName);
    if (!cName) {
      break error;
    }

    if (value !== null) {
      const children = libxml.xmlNewDocText(doc, value);
      XmlTreeCommonStruct.setChildren(cur, children);
      if (!children) {
        break error;
      }
      XmlTreeCommonStruct.setLast(cur, 0);
      let tmp = children;
      while (tmp) {
        XmlTreeCommonStruct.setParent(tmp, cur);
        if (!XmlTreeCommonStruct.next(tmp)) {
          XmlTreeCommonStruct.setLast(cur, tmp);
        }
        tmp = XmlTreeCommonStruct.next(tmp);
      }

      if (doc) {
        const res = libxml.xmlIsID(doc, node, cur);
        if (res < 0) {
          break error;
        }
        if (res === 1 && libxml.xmlAddIDSafe(cur, value) < 0) {
          break error;
        }
      }
    }

    if (!XmlNodeStruct.properties(node)) {
      XmlNodeStruct.setProperties(node, cur);
    } else {
      XmlTreeCommonStruct.setNext(lastProp, cur);
      XmlTreeCommonStruct.setPrev(cur, lastProp);
    }

    return cur;
  }
  libxml.xmlFreeProp(cur);
  return 0;
}

function buildTree(doc: number, xmlOutputNode: number, gumboNode: GumboNode): void {
  const libxml = Nokogiri.LibXml2!;
  const parents: [gumboNode: GumboNode, childIndex: number][] = [];
  let xmlRoot = 0;
  let xmlNode = xmlOutputNode;
  let childIndex = 0;

  while (true) {
    const children = (
      (gumboNode as { content?: GumboParent }).content ?? (gumboNode as GumboParent)
    ).childNodes;
    if (childIndex >= children.length) {
      if (xmlNode === xmlOutputNode) return;
      [gumboNode, childIndex] = parents.pop()!;
      xmlNode = libxml.XmlTreeCommonStruct.parent(xmlNode);
      if (xmlNode === xmlOutputNode) xmlRoot = 0;
      continue;
    }
    const gumboChild = children[childIndex++] as GumboNode & StartPos;
    let xmlChild: number;

    if (defaultTreeAdapter.isTextNode(gumboChild)) {
      xmlChild = libxml.xmlNewDocText(doc, gumboChild.value);
      setLine(xmlChild, gumboChild.startLine);
      libxml.xmlAddChild(xmlNode, xmlChild);
    } else if (isCdataNode(gumboChild)) {
      xmlChild = libxml.xmlNewCDataBlock(doc, gumboChild.value);
      setLine(xmlChild, gumboChild.startLine);
      libxml.xmlAddChild(xmlNode, xmlChild);
    } else if (defaultTreeAdapter.isCommentNode(gumboChild)) {
      xmlChild = libxml.xmlNewDocComment(doc, gumboChild.data);
      setLine(xmlChild, gumboChild.startLine);
      libxml.xmlAddChild(xmlNode, xmlChild);
    } else if (defaultTreeAdapter.isElementNode(gumboChild)) {
      xmlChild = libxml.xmlNewDocNode(doc, 0, gumboChild.tagName);
      setLine(xmlChild, gumboChild.startLine);
      if (!xmlRoot) xmlRoot = xmlChild;
      let ns = 0;
      switch (gumboChild.namespaceURI) {
        case html.NS.SVG:
          ns = lookupOrAddNs(doc, xmlRoot, "http://www.w3.org/2000/svg", "svg");
          break;
        case html.NS.MATHML:
          ns = lookupOrAddNs(doc, xmlRoot, "http://www.w3.org/1998/Math/MathML", "math");
          break;
      }
      if (ns) libxml.xmlSetNs(xmlChild, ns);
      libxml.xmlAddChild(xmlNode, xmlChild);

      let lastProp = 0;
      for (const attr of gumboChild.attrs) {
        switch (attr.namespace) {
          case html.NS.XLINK:
            ns = lookupOrAddNs(doc, xmlRoot, "http://www.w3.org/1999/xlink", "xlink");
            break;
          case html.NS.XML:
            ns = lookupOrAddNs(doc, xmlRoot, "http://www.w3.org/XML/1998/namespace", "xml");
            break;
          case html.NS.XMLNS:
            ns = lookupOrAddNs(doc, xmlRoot, "http://www.w3.org/2000/xmlns/", "xmlns");
            break;
          default:
            ns = 0;
        }

        lastProp = appendProperty(xmlChild, ns, attr.name, attr.value, lastProp);
      }

      parents.push([gumboNode, childIndex]);
      childIndex = 0;
      gumboNode = gumboChild;
      xmlNode = xmlChild;
    }
  }
}

function computeQuirksMode(
  name: string | null,
  pubid: string | null,
  sysid: string | null,
): number {
  const parser = new Parser<DefaultTreeAdapterMap>();
  parser.onDoctype({
    type: Token.TokenType.DOCTYPE,
    name,
    publicId: pubid,
    systemId: sysid,
    forceQuirks: false,
    location: null,
  });
  return {
    [html.DOCUMENT_MODE.NO_QUIRKS]: HTML5.QuirksMode.NO_QUIRKS,
    [html.DOCUMENT_MODE.QUIRKS]: HTML5.QuirksMode.QUIRKS,
    [html.DOCUMENT_MODE.LIMITED_QUIRKS]: HTML5.QuirksMode.LIMITED_QUIRKS,
  }[defaultTreeAdapter.getDocumentMode(parser.document)];
}

const $ = html.TAG_ID;

const InsertionMode = {
  INITIAL: 0,
  BEFORE_HEAD: 2,
  IN_HEAD: 3,
  IN_HEAD_NO_SCRIPT: 4,
  AFTER_HEAD: 5,
  IN_BODY: 6,
  TEXT: 7,
  IN_TABLE_TEXT: 9,
  IN_TABLE: 8,
  IN_CAPTION: 10,
  IN_COLUMN_GROUP: 11,
  IN_TABLE_BODY: 12,
  IN_ROW: 13,
  IN_CELL: 14,
  IN_SELECT: 15,
  IN_SELECT_IN_TABLE: 16,
  IN_TEMPLATE: 17,
  AFTER_BODY: 18,
  IN_FRAMESET: 19,
  AFTER_FRAMESET: 20,
  AFTER_AFTER_BODY: 21,
  AFTER_AFTER_FRAMESET: 22,
} as const;

const TokenizerState = {
  COMMENT_START: 42,
  CDATA_SECTION: 68,
  CHARACTER_REFERENCE: 71,
  AMBIGUOUS_AMPERSAND: 72,
  DOCTYPE_PUBLIC_IDENTIFIER_DOUBLE_QUOTED: 58,
  DOCTYPE_SYSTEM_IDENTIFIER_DOUBLE_QUOTED: 64,
} as const;

const DECODING_MODE_LEGACY = 0;

type EntityDecoder = {
  startEntity(decodeMode: number): void;
  write(input: string, offset: number): number;
};

type GumboError = {
  code: string;
  offset: number;
  originalText: string;
  state: number;
  line: number;
  column: number;
  parser: {
    inputType: Token.TokenType;
    inputName: string | null;
    tagStack: string[];
    initial: boolean;
  } | null;
};

function handleTokenizerError(error: GumboError, input: string): string {
  const next = input.codePointAt(error.offset) ?? 0;
  const codepoint = next === 0x0d ? 0x0a : next;
  const originalText = error.originalText;
  const digits = /^&#([xX]?)([0-9a-fA-F]*)/.exec(originalText);
  const reference = digits ? parseInt(digits[2] || "0", digits[1] ? 16 : 10) : 0;
  const u = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
  switch (error.code) {
    case "abrupt-closing-of-empty-comment":
      return `Empty comment abruptly closed by '${error.state === TokenizerState.COMMENT_START ? ">" : "->"}', use '-->'.`;
    case "abrupt-doctype-public-identifier":
      return `DOCTYPE public identifier missing closing ${error.state === TokenizerState.DOCTYPE_PUBLIC_IDENTIFIER_DOUBLE_QUOTED ? 'quotation mark (")' : "apostrophe (')"}.`;
    case "abrupt-doctype-system-identifier":
      return `DOCTYPE system identifier missing closing ${error.state === TokenizerState.DOCTYPE_SYSTEM_IDENTIFIER_DOUBLE_QUOTED ? 'quotation mark (")' : "apostrophe (')"}.`;
    case "absence-of-digits-in-numeric-character-reference":
      return `Numeric character reference '${originalText}' does not contain any ${digits?.[1] ? "hexadecimal " : ""}digits.`;
    case "cdata-in-html-content":
      return "CDATA section outside foreign (SVG or MathML) content.";
    case "character-reference-outside-unicode-range":
      return `Numeric character reference '${originalText}' references a code point that is outside the valid Unicode range.`;
    case "control-character-in-input-stream":
      return `Input contains prohibited control code point U+${u(codepoint)}.`;
    case "control-character-reference":
      return `Numeric character reference '${originalText}' references prohibited control code point U+${u(reference)}.`;
    case "end-tag-with-attributes":
      return "End tag contains attributes.";
    case "duplicate-attribute":
      return "Tag contains multiple attributes with the same name.";
    case "end-tag-with-trailing-solidus":
      return "End tag ends with '/>', use '>'.";
    case "eof-before-tag-name":
      return "End of input where a tag name is expected.";
    case "eof-in-cdata":
      return "End of input in CDATA section.";
    case "eof-in-comment":
      return "End of input in comment.";
    case "eof-in-doctype":
      return "End of input in DOCTYPE.";
    case "eof-in-script-html-comment-like-text":
      return "End of input in text that resembles an HTML comment inside script element content.";
    case "eof-in-tag":
      return "End of input in tag.";
    case "incorrectly-closed-comment":
      return "Comment closed incorrectly by '--!>', use '-->'.";
    case "incorrectly-opened-comment":
      return "Comment, DOCTYPE, or CDATA opened incorrectly, use '<!--', '<!DOCTYPE', or '<![CDATA['.";
    case "invalid-character-sequence-after-doctype-name":
      return "Invalid character sequence after DOCTYPE name, expected 'PUBLIC', 'SYSTEM', or '>'.";
    case "invalid-first-character-of-tag-name":
      if (codepoint < 0x80 && codepoint >= 0x20 && codepoint !== 0x7f)
        return `Invalid first character of tag name '${String.fromCodePoint(codepoint)}'.`;
      else return `Invalid first code point of tag name U+${u(codepoint)}.`;
    case "missing-attribute-value":
      return "Missing attribute value.";
    case "missing-doctype-name":
      return "Missing DOCTYPE name.";
    case "missing-doctype-public-identifier":
      return "Missing DOCTYPE public identifier.";
    case "missing-doctype-system-identifier":
      return "Missing DOCTYPE system identifier.";
    case "missing-end-tag-name":
      return "Missing end tag name.";
    case "missing-quote-before-doctype-public-identifier":
      return "Missing quote before DOCTYPE public identifier.";
    case "missing-quote-before-doctype-system-identifier":
      return "Missing quote before DOCTYPE system identifier.";
    case "missing-semicolon-after-character-reference":
      return `Missing semicolon after character reference '${originalText}'.`;
    case "missing-whitespace-after-doctype-public-keyword":
      return "Missing whitespace after 'PUBLIC' keyword.";
    case "missing-whitespace-after-doctype-system-keyword":
      return "Missing whitespace after 'SYSTEM' keyword.";
    case "missing-whitespace-before-doctype-name":
      return "Missing whitespace between 'DOCTYPE' keyword and DOCTYPE name.";
    case "missing-whitespace-between-attributes":
      return "Missing whitespace between attributes.";
    case "missing-whitespace-between-doctype-public-and-system-identifiers":
      return "Missing whitespace between DOCTYPE public and system identifiers.";
    case "nested-comment":
      return "Nested comment.";
    case "noncharacter-character-reference":
      return `Numeric character reference '${originalText}' references noncharacter U+${u(reference)}.`;
    case "noncharacter-in-input-stream":
      return `Input contains noncharacter U+${u(codepoint)}.`;
    case "non-void-html-element-start-tag-with-trailing-solidus":
      return "Start tag of nonvoid HTML element ends with '/>', use '>'.";
    case "null-character-reference":
      return `Numeric character reference '${originalText}' references U+0000.`;
    case "surrogate-character-reference":
      return `Numeric character reference '${originalText}' references surrogate U+${reference.toString(16).toUpperCase().padStart(4, " ")}.`;
    case "surrogate-in-input-stream":
      return `Input contains surrogate U+${u(codepoint)}.`;
    case "unexpected-character-after-doctype-system-identifier":
      return "Unexpected character after DOCTYPE system identifier.";
    case "unexpected-character-in-attribute-name":
      return `Unexpected character (${String.fromCodePoint(codepoint)}) in attribute name.`;
    case "unexpected-character-in-unquoted-attribute-value":
      return `Unexpected character (${String.fromCodePoint(codepoint)}) in unquoted attribute value.`;
    case "unexpected-equals-sign-before-attribute-name":
      return "Unexpected '=' before an attribute name.";
    case "unexpected-null-character":
      return "Input contains unexpected U+0000.";
    case "unexpected-question-mark-instead-of-tag-name":
      return "Unexpected '?' where start tag name is expected.";
    case "unexpected-solidus-in-tag":
      return "Unexpected '/' in tag.";
    case "unknown-named-character-reference":
      return `Unknown named character reference '${originalText}'.`;
  }
  return "";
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

const NONCLOSABLE_TAGS = new Set([
  "dd",
  "dt",
  "li",
  "optgroup",
  "option",
  "p",
  "rb",
  "rp",
  "rt",
  "rtc",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "body",
  "html",
]);

const DOCTYPE_REPORTED_INSERTION_MODES: number[] = [
  InsertionMode.INITIAL,
  InsertionMode.BEFORE_HEAD,
  InsertionMode.IN_HEAD,
  InsertionMode.IN_HEAD_NO_SCRIPT,
  InsertionMode.AFTER_HEAD,
  InsertionMode.IN_TABLE_TEXT,
];

const BODY_EOF_INSERTION_MODES: number[] = [
  InsertionMode.IN_BODY,
  InsertionMode.IN_TABLE,
  InsertionMode.IN_CAPTION,
  InsertionMode.IN_COLUMN_GROUP,
  InsertionMode.IN_TABLE_BODY,
  InsertionMode.IN_ROW,
  InsertionMode.IN_CELL,
  InsertionMode.IN_SELECT,
  InsertionMode.IN_SELECT_IN_TABLE,
];

const UNREPORTED_POPS: number[] = [$.TABLE, $.SELECT, $.TEMPLATE];

const TABLE_SECTION_TAGS: number[] = [
  $.CAPTION,
  $.COL,
  $.COLGROUP,
  $.TBODY,
  $.TD,
  $.TFOOT,
  $.TH,
  $.THEAD,
  $.TR,
];

const CELL_OWN_TAGS: number[] = [...TABLE_SECTION_TAGS, $.TABLE, $.BODY, $.HTML];

const HTML_IN_BODY_INSERTION_MODES: number[] = [
  InsertionMode.BEFORE_HEAD,
  InsertionMode.IN_HEAD,
  InsertionMode.IN_HEAD_NO_SCRIPT,
  InsertionMode.AFTER_HEAD,
  InsertionMode.IN_COLUMN_GROUP,
  InsertionMode.IN_SELECT,
  InsertionMode.IN_SELECT_IN_TABLE,
  InsertionMode.IN_FRAMESET,
  InsertionMode.AFTER_FRAMESET,
  InsertionMode.AFTER_AFTER_FRAMESET,
];

const IN_BODY_INSERTION_MODES: number[] = [
  InsertionMode.IN_CELL,
  InsertionMode.IN_CAPTION,
  InsertionMode.IN_TEMPLATE,
];

const SELECT_INSERTION_MODES: number[] = [
  InsertionMode.IN_SELECT,
  InsertionMode.IN_SELECT_IN_TABLE,
];

const SELECT_OWN_TAGS: number[] = [$.OPTION, $.OPTGROUP, $.HR, $.SCRIPT, $.TEMPLATE];

const TABLE_TEXT_NODE_TAGS: number[] = [$.TABLE, $.TBODY, $.TEMPLATE, $.TFOOT, $.THEAD, $.TR];
const TABLE_INSERTION_MODES: number[] = [
  InsertionMode.IN_TABLE,
  InsertionMode.IN_TABLE_BODY,
  InsertionMode.IN_ROW,
];

const TABLE_SCOPE_INSERTION_MODES: number[] = [
  ...TABLE_INSERTION_MODES,
  InsertionMode.IN_CAPTION,
  InsertionMode.IN_CELL,
];

const AFTER_BODY_INSERTION_MODES: number[] = [
  InsertionMode.AFTER_BODY,
  InsertionMode.AFTER_AFTER_BODY,
];

const FRAMESET_INSERTION_MODES: number[] = [
  InsertionMode.IN_FRAMESET,
  InsertionMode.AFTER_FRAMESET,
  InsertionMode.AFTER_AFTER_FRAMESET,
];

const CONSUMED_BEFORE_CRLF = /(?:#[xX]?)?\r(?=\n)/y;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
class GumboParser extends Parser<DefaultTreeAdapterMap> {
  errors: GumboError[] = [];
  input = "";
  maxErrors = -1;
  private maxTreeDepth = -1;
  private errCount = 0;
  private token: Token.Token | null = null;
  private adoptionAgencyCalls = 0;
  private pendingCharacterToken = 0;
  private anyOtherEndTag = false;
  private endTagErrCount = 0;
  private charOffsets = new WeakMap<Token.CharacterToken, number[]>();
  private entity: [Token.CharacterToken | null, number] = [null, 0];
  private lexStart = 0;
  private tokenStart = 0;
  private cdataStart = -1;
  private isInCdata = false;
  private linePosition: [offset: number, line: number] = [0, 1];
  private lexed = 1;
  private readingReference = false;
  private inputStreamError: ParserError | null = null;
  private tokenizerErrors: [ParserError, Token.CharacterToken, number][] = [];

  /** @perf 2.4x — PERMANENT */
  setInput(input: string, maxAttributes: number, maxErrors: number, maxTreeDepth: number): this {
    this.input = input;
    this.maxErrors = maxErrors;
    this.maxTreeDepth = maxTreeDepth;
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
    this.watchPositions();
    if (input.includes("[CDATA[")) this.watchCdataSections();
    if (/<template/i.test(input)) this.watchTableScope();
    if (input.includes("\r\n")) this.watchCharacterReferences();
    if (maxErrors === 0) return this;
    this.watchOpenElements();
    this.watchCharacterTokens();
    return this;
  }

  override onItemPush(node: GumboParent, tid: number, isTop: boolean): void {
    super.onItemPush(node, tid, isTop);
    const { openElements, maxTreeDepth } = this;
    if (maxTreeDepth < 0 || openElements.depth <= maxTreeDepth) return;
    const tokenizer = this.tokenizer as unknown as { _consume(): number };
    const consume = (Object.getPrototypeOf(tokenizer) as typeof tokenizer)._consume;
    tokenizer._consume = () => {
      if (openElements.depth > maxTreeDepth) {
        throw new ArgumentError("Document tree depth limit exceeded");
      }
      return consume.call(tokenizer);
    };
  }

  /** @perf 1.1x — PERMANENT */
  private watchPositions(): void {
    const tokenizer = this.tokenizer as unknown as {
      options: object;
      currentToken: Token.Token | null;
      currentLocation: { startOffset: number } | null;
      getCurrentLocation(offset: number): { startOffset: number } | null;
    };
    const { preprocessor } = this.tokenizer;
    tokenizer.options = { ...this.options, sourceCodeLocationInfo: true };
    this.options.sourceCodeLocationInfo = false;
    tokenizer.getCurrentLocation = (offset) =>
      offset === 0 && tokenizer.currentToken !== null
        ? null
        : { startOffset: preprocessor.offset - offset };
    tokenizer.currentLocation = tokenizer.getCurrentLocation(-1);
  }

  private startLine(): number {
    return this.lineAt(this.token!.location!.startOffset);
  }

  override _createElement(
    tagName: string,
    namespaceURI: html.NS,
    attrs: Token.Attribute[],
    intendedParent: GumboParent,
  ): DefaultTreeAdapterMap["element"] {
    const element = super._createElement(tagName, namespaceURI, attrs, intendedParent);
    const pos = attrs as Token.Attribute[] & Partial<StartPos>;
    pos.startLine ??= this.token === null ? 0 : this.startLine();
    (element as typeof element & Partial<StartPos>).startLine = pos.startLine;
    return element;
  }

  override _appendCommentNode(token: Token.CommentToken, parent: GumboParent): void {
    super._appendCommentNode(token, parent);
    Object.assign(parent.childNodes.at(-1)!, { startLine: this.startLine() });
  }

  private watchCdataSections(): void {
    const tokenizer = this.tokenizer as unknown as {
      state: number;
      inForeignNode: boolean;
      currentLocation: Token.Location | null;
      getCurrentLocation(offset: number): Token.Location | null;
      _emitCurrentCharacterToken(nextLocation: null): void;
      _stateMarkupDeclarationOpen(cp: number): void;
      _stateCdataSectionEnd(cp: number): void;
    };
    for (const name of ["_stateMarkupDeclarationOpen", "_stateCdataSectionEnd"] as const) {
      const state = tokenizer[name];
      tokenizer[name] = (cp) => {
        const { inForeignNode } = tokenizer;
        if (this.tokenizer.preprocessor.startsWith("[CDATA[", true)) {
          tokenizer._emitCurrentCharacterToken(null);
          tokenizer.inForeignNode = this.currentNotInHTML;
        }
        state.call(tokenizer, cp);
        tokenizer.inForeignNode = inForeignNode;
        const isInCdata = tokenizer.state >= TokenizerState.CDATA_SECTION;
        if (isInCdata === this.isInCdata) return;
        tokenizer._emitCurrentCharacterToken(null);
        tokenizer.currentLocation = tokenizer.getCurrentLocation(-1);
        this.isInCdata = isInCdata;
      };
    }
  }

  private watchCharacterReferences(): void {
    const tokenizer = this.tokenizer as unknown as {
      _flushCodePointConsumedAsCharacterReference(cp: number): void;
      _isCharacterReferenceInAttribute(): boolean;
      _extendRunWith(text: string, cpOffset: number): void;
      preprocessor: { html: string; pos: number; skipNextNewLine: boolean };
    };
    const { preprocessor } = tokenizer;
    const flush = tokenizer._flushCodePointConsumedAsCharacterReference;
    tokenizer._flushCodePointConsumedAsCharacterReference = (cp) => {
      flush.call(tokenizer, cp);
      if (cp !== 0x26 || !tokenizer._isCharacterReferenceInAttribute()) return;
      CONSUMED_BEFORE_CRLF.lastIndex = preprocessor.pos + 1;
      const consumed = CONSUMED_BEFORE_CRLF.exec(preprocessor.html);
      if (consumed === null) return;
      preprocessor.pos += consumed[0].length;
      preprocessor.skipNextNewLine = false;
      tokenizer._extendRunWith(consumed[0], 0);
    };
  }

  private watchTableScope(): void {
    const stack = this.openElements;
    const hasAnElementInTableScope = (tagNames: number[]) =>
      stack.indexOfTopmostOf(tagNames) > stack.indexOfTopmostOf([$.TEMPLATE]);
    const hasInTableScope = stack.hasInTableScope;
    stack.hasInTableScope = (tagName) =>
      hasInTableScope.call(stack, tagName) && hasAnElementInTableScope([tagName]);
    const hasTableBodyContextInTableScope = stack.hasTableBodyContextInTableScope;
    stack.hasTableBodyContextInTableScope = () =>
      hasTableBodyContextInTableScope.call(stack) &&
      hasAnElementInTableScope([$.TBODY, $.TFOOT, $.THEAD]);
  }

  private watchOpenElements(): void {
    const stack = this.openElements;
    const tagToken = () => this.token as Token.TagToken;
    const isStartTag = (...ids: number[]) =>
      this.token!.type === Token.TokenType.START_TAG && ids.includes(tagToken().tagID);

    const popUntilTagNamePopped = stack.popUntilTagNamePopped;
    stack.popUntilTagNamePopped = (tagName) => {
      this.anyOtherEndTag = false;
      if (this.token!.type === Token.TokenType.EOF) this.parserAddParseError();
      else if (
        stack.currentTagId !== tagName &&
        !UNREPORTED_POPS.includes(tagName) &&
        !isStartTag($.BUTTON)
      ) {
        this.parserAddParseError();
      }
      popUntilTagNamePopped.call(stack, tagName);
    };
    const popUntilNumberedHeaderPopped = stack.popUntilNumberedHeaderPopped;
    stack.popUntilNumberedHeaderPopped = () => {
      if (stack.currentTagId !== tagToken().tagID) this.parserAddParseError();
      popUntilNumberedHeaderPopped.call(stack);
    };
    const popUntilTableCellPopped = stack.popUntilTableCellPopped;
    stack.popUntilTableCellPopped = () => {
      if (stack.currentTagId !== (hasInTableScope.call(stack, $.TD) ? $.TD : $.TH)) {
        this.parserAddParseError();
      }
      popUntilTableCellPopped.call(stack);
    };
    const hasInTableScope = stack.hasInTableScope;
    stack.hasInTableScope = (tagName) => {
      const token = tagToken();
      const inScope = hasInTableScope.call(stack, tagName);
      if (!TABLE_SCOPE_INSERTION_MODES.includes(this.insertionMode)) return inScope;
      if (isStartTag($.TABLE) && tagName === $.TABLE) this.parserAddParseError();
      else if (!inScope && !(token.type === Token.TokenType.START_TAG && tagName === $.TD)) {
        this.parserAddParseError();
      }
      return inScope;
    };
    const hasTableBodyContextInTableScope = stack.hasTableBodyContextInTableScope;
    stack.hasTableBodyContextInTableScope = () => {
      const inScope = hasTableBodyContextInTableScope.call(stack);
      if (!inScope) this.parserAddParseError();
      return inScope;
    };
    const clearBackToTableBodyContext = stack.clearBackToTableBodyContext;
    stack.clearBackToTableBodyContext = () => {
      if (isStartTag($.TD, $.TH)) this.parserAddParseError();
      clearBackToTableBodyContext.call(stack);
    };
    const pop = stack.pop;
    stack.pop = () => {
      if (
        isStartTag($.H1, $.H2, $.H3, $.H4, $.H5, $.H6) &&
        html.NUMBERED_HEADERS.has(stack.currentTagId!)
      ) {
        this.parserAddParseError();
      }
      pop.call(stack);
    };
    const remove = stack.remove;
    stack.remove = (element) => {
      if (
        this.token!.type === Token.TokenType.END_TAG &&
        tagToken().tagID === $.FORM &&
        stack.current !== element
      ) {
        this.parserAddParseError();
      }
      remove.call(stack, element);
    };
    const generateImpliedEndTags = stack.generateImpliedEndTags;
    stack.generateImpliedEndTags = () => {
      generateImpliedEndTags.call(stack);
      if (isStartTag($.RB, $.RTC) && stack.currentTagId !== $.RUBY) this.parserAddParseError();
    };
    const generateImpliedEndTagsWithExclusion = stack.generateImpliedEndTagsWithExclusion;
    stack.generateImpliedEndTagsWithExclusion = (exclusionId) => {
      generateImpliedEndTagsWithExclusion.call(stack, exclusionId);
      if (exclusionId === $.RTC && isStartTag($.RP, $.RT)) {
        if (stack.currentTagId !== $.RUBY && stack.currentTagId !== $.RTC) {
          this.parserAddParseError();
        }
      } else {
        this.anyOtherEndTag = "tagID" in this.token! && this.token.tagID === exclusionId;
      }
    };
    const shortenToLength = stack.shortenToLength;
    stack.shortenToLength = (idx) => {
      if (this.anyOtherEndTag && stack.stackTop !== idx) this.parserAddParseError();
      this.anyOtherEndTag = false;
      shortenToLength.call(stack, idx);
    };

    const formatting = this.activeFormattingElements;
    const getElementEntryInScopeWithTagName = formatting.getElementEntryInScopeWithTagName;
    formatting.getElementEntryInScopeWithTagName = (tagName) => {
      const entry = getElementEntryInScopeWithTagName.call(formatting, tagName);
      if (this.token!.type === Token.TokenType.START_TAG && this.adoptionAgencyCalls++ === 0) {
        if (tagToken().tagID === $.A) {
          if (entry) this.parserAddParseError();
          return entry;
        }
        this.parserAddParseError();
      }
      if (entry) {
        if (!stack.contains(entry.element)) this.parserAddParseError();
        else if (!stack.hasInScope(tagToken().tagID)) this.parserAddParseError();
        else if (entry.element !== stack.current) this.parserAddParseError();
      }
      return entry;
    };

    let fosterParentInsertions = false;
    Object.defineProperty(this, "fosterParentingEnabled", {
      get: () => fosterParentInsertions,
      set: (value: boolean) => {
        if (value && !fosterParentInsertions) this.handleInTable();
        fosterParentInsertions = value;
      },
    });
  }

  private handleInTable(): void {
    if (this.insertionMode === InsertionMode.IN_TABLE_TEXT) {
      this.addCharacterErrors(this.pendingCharacterTokens[this.pendingCharacterToken++]);
    } else if (this.token!.type === Token.TokenType.NULL_CHARACTER) {
      return;
    } else if ("chars" in this.token!) {
      this.addCharacterErrors(this.token);
    } else {
      this.parserAddParseError();
      this.handleInBody(this.token!);
      this.endTagErrCount = this.errCount;
    }
  }

  private handleInBody(token: Token.Token): void {
    const stack = this.openElements;
    if (token.type === Token.TokenType.START_TAG) {
      if (
        token.tagID === $.HTML ||
        token.tagID === $.BODY ||
        token.tagID === $.FRAMESET ||
        (token.tagID === $.FORM && this.formElement != null && stack.tmplCount === 0) ||
        (token.tagID === $.BUTTON && stack.hasInScope($.BUTTON)) ||
        token.tagID === $.IMAGE ||
        token.tagID === $.FRAME ||
        token.tagID === $.HEAD ||
        TABLE_SECTION_TAGS.includes(token.tagID)
      ) {
        this.parserAddParseError(token);
      }
    } else if (token.type === Token.TokenType.END_TAG) {
      if (token.tagID === $.BODY || token.tagID === $.HTML) {
        if (stack.hasInScope($.BODY) && this.stackContainsNonclosableElement()) {
          this.parserAddParseError(token);
        }
      }
    }
  }

  addTokenizerError(err: ParserError): void {
    const inputStream = /-in-input-stream$/.test(err.code);
    const reference = /^(?!unknown-named).*character-reference/.test(err.code);
    if (inputStream) this.inputStreamError = err;
    if (err.code === "cdata-in-html-content") this.readChar();
    if (reference) {
      this.readingReference = true;
      this.readChar(err.startOffset);
      this.readingReference = false;
    }
    Object.assign(err, { state: (this.tokenizer as unknown as { state: number }).state });
    if (err.code === "duplicate-attribute") {
      err.startOffset -= this.tokenizer["currentAttr"].name.length;
    } else if (err.code.startsWith("end-tag-with-")) {
      err.startOffset = this.lexStart;
    }
    const pending = this.tokenizer["currentCharacterToken"];
    if (pending === null) {
      this.flushTokenizerErrors(null, 0);
      this.addError(err, null);
    } else {
      const offsets = this.charOffsets.get(pending)!;
      const nextLexed = err.startOffset === this.lexStart && this.lexStart !== this.cdataStart;
      const index =
        reference || this.readingReference
          ? Number(pending === this.entity[0] && this.entity[1])
          : offsets.length - (inputStream && nextLexed ? this.lexed : 0);
      this.tokenizerErrors.push([err, pending, index]);
    }
  }

  private readChar(offset = this.tokenizer.preprocessor.offset + 1): void {
    const preprocessor = this.tokenizer.preprocessor;
    const { pos } = preprocessor;
    preprocessor.pos += offset - 1 - preprocessor.offset;
    preprocessor.advance();
    preprocessor.retreat(1);
    preprocessor.pos = pos;
  }

  private readEndTagName(): void {
    const { preprocessor } = this.tokenizer;
    const name = /[A-Za-z]+/y;
    name.lastIndex = preprocessor.offset;
    if (!name.test(this.input)) return;
    const { length } = this.tokenizerErrors;
    this.readChar(name.lastIndex);
    if (this.tokenizerErrors.length === length) return;
    this.tokenizerErrors.at(-1)![2] =
      this.charOffsets.get(this.tokenizer["currentCharacterToken"]!)!.length - 2;
    (preprocessor as unknown as { lastErrOffset: number }).lastErrOffset = -1;
  }

  private flushTokenizerErrors(token: Token.Token | null, index: number): void {
    const queue = this.tokenizerErrors;
    while (queue.length > 0 && (queue[0][1] !== token || queue[0][2] <= index)) {
      this.addError(queue.shift()![0], null);
    }
  }

  private handleToken<T extends Token.Token>(token: T): T {
    this.flushTokenizerErrors(token, 0);
    if (!("chars" in token) && this.token !== token) {
      this.tokenStart = this.lexStart;
      if (token.type !== Token.TokenType.EOF) {
        this.lexStart = this.tokenizer.preprocessor.offset + 1;
        if (this.maxErrors !== 0) this.readChar();
      }
    }
    this.token = token;
    this.adoptionAgencyCalls = 0;
    this.pendingCharacterToken = 0;
    this.anyOtherEndTag = false;
    return token;
  }

  parserAddParseError(token: Token.Token = this.token!): void {
    this._err(token, "generic-parser" as ErrorCodes);
  }

  private addCharacterErrors(token: Token.CharacterToken, times = [1]): void {
    if (this.maxErrors === 0) return;
    const chars = [...token.chars];
    const offsets = this.charOffsets.get(token)!.slice(-chars.length);
    for (const [index, startOffset] of offsets.entries()) {
      this.flushTokenizerErrors(token, index);
      const err = { code: "generic-parser", startOffset };
      for (let i = 0; i < (times[index] ?? times.at(-1)!); i++) {
        this.addError(err as unknown as ParserError, token);
      }
    }
  }

  private watchCharacterTokens(): void {
    const tokenizer = this.tokenizer as unknown as {
      _startCharacterReference(): void;
      _stateCharacterReference(): void;
      _isCharacterReferenceInAttribute(): boolean;
      entityStartPos: number;
      state: number;
      entityDecoder: { constructor: new (emitCodePoint: () => void) => EntityDecoder };
      _extendRun(cp: number): void;
      _extendRunWith(text: string, cpOffset: number): void;
      _emitChars(ch: string, cpOffset?: number): void;
      _stateMarkupDeclarationOpen(cp: number): void;
      _stateCdataSectionEnd(cp: number): void;
    };
    for (const name of ["_stateMarkupDeclarationOpen", "_stateCdataSectionEnd"] as const) {
      const state = tokenizer[name];
      tokenizer[name] = (cp) => {
        state.call(tokenizer, cp);
        const offset = this.tokenizer.preprocessor.offset;
        if (cp === 0x3e || this.input.startsWith("[CDATA[", offset - 6)) {
          this.lexStart = this.cdataStart = offset + 1;
        }
      };
    }
    let reconsumed = 0;
    const emitChars = tokenizer._emitChars;
    tokenizer._emitChars = (ch, cpOffset = 0) => {
      reconsumed = -cpOffset;
      emitChars.call(tokenizer, ch, cpOffset);
      if (ch === "</") this.readEndTagName();
      if (ch === "<!") this.readChar();
      const err = this.inputStreamError;
      const next = this.tokenizer.preprocessor.offset + Number(ch === "<!");
      if ((reconsumed > 0 || ch === "<!") && err?.startOffset === next) {
        const pending = this.tokenizer["currentCharacterToken"]!;
        const index = this.charOffsets.get(pending)!.length - 1;
        if (ch === "<!") this.tokenizerErrors.at(-1)![2] = index - 1;
        this.tokenizerErrors.push([err, pending, index]);
      }
      reconsumed = 0;
    };
    const startCharacterReference = tokenizer._startCharacterReference;
    tokenizer._startCharacterReference = () => {
      const pending = this.tokenizer["currentCharacterToken"];
      this.entity = [pending, pending === null ? 0 : this.charOffsets.get(pending)!.length];
      this.lexed = 0;
      startCharacterReference.call(tokenizer);
    };
    const stateCharacterReference = tokenizer._stateCharacterReference;
    tokenizer._stateCharacterReference = () => {
      stateCharacterReference.call(tokenizer);
      const preprocessor = this.tokenizer.preprocessor as unknown as {
        pos: number;
        lastErrOffset: number;
      };
      const failed = preprocessor.pos === tokenizer.entityStartPos;
      if (!failed) return;
      if (!tokenizer._isCharacterReferenceInAttribute()) preprocessor.lastErrOffset = -1;
      else {
        const start = this.tokenizer.preprocessor.offset + 1;
        const decoder = new tokenizer.entityDecoder.constructor(() => {});
        decoder.startEntity(DECODING_MODE_LEGACY);
        if (/[0-9A-Za-z]/.test(this.input[start] ?? "") && decoder.write(this.input, start) <= 0) {
          tokenizer.state = TokenizerState.AMBIGUOUS_AMPERSAND;
        }
      }
    };
    const append = (ch: string): void => {
      const token = this.tokenizer["currentCharacterToken"];
      if (token === null || this.tokenizer["currentToken"] !== null) return;
      let offsets = this.charOffsets.get(token);
      if (offsets === undefined) this.charOffsets.set(token, (offsets = []));
      const { state } = this.tokenizer as unknown as { state: number };
      this.lexed = state === TokenizerState.CHARACTER_REFERENCE ? this.lexed + 1 : 1;
      for (const _ of ch) offsets.push(this.lexStart++);
      const offset = this.tokenizer.preprocessor.offset;
      if (reconsumed > 0) this.lexStart = offset - reconsumed + 1;
      else {
        const astral = this.input.codePointAt(offset)! > 0xffff;
        this.lexStart = offset + (astral || this.input.startsWith("\r\n", offset) ? 2 : 1);
      }
    };
    const extendRun = tokenizer._extendRun;
    tokenizer._extendRun = (cp) => {
      extendRun.call(tokenizer, cp);
      append(String.fromCodePoint(cp));
    };
    const extendRunWith = tokenizer._extendRunWith;
    tokenizer._extendRunWith = (text, cpOffset) => {
      extendRunWith.call(tokenizer, text, cpOffset);
      append(text);
    };
  }

  addError(err: ParserError, token: Token.Token | null): void {
    this.errCount++;
    if (this.maxErrors >= 0 && this.errors.length >= this.maxErrors) return;
    const tokenizerError =
      token === null || err.code === "non-void-html-element-start-tag-with-trailing-solidus";
    const tag = token as Token.TagToken | null;
    const input = this.input;
    let offset = err.startOffset;
    let originalText = "";
    if (err.code.includes("character-reference")) {
      offset = input.lastIndexOf("&", err.startOffset - 1);
      const end = err.startOffset + Number(input.startsWith("\r\n", err.startOffset));
      originalText = input.slice(offset, end);
    } else if (err.code === "cdata-in-html-content") {
      offset = input.lastIndexOf("<", err.startOffset);
    }
    let column = 1;
    let lineStart = offset;
    while (lineStart > 0 && input[lineStart - 1] !== "\n" && input[lineStart - 1] !== "\r") {
      lineStart--;
    }
    for (const ch of input.slice(lineStart, offset)) {
      if (ch === "\t") column = (Math.trunc(column / 8) + 1) * 8;
      else column++;
    }
    this.errors.push({
      code: tokenizerError ? err.code : "generic-parser",
      offset,
      originalText,
      state: (err as ParserError & { state: number }).state,
      line: this.lineAt(offset),
      column,
      parser: tokenizerError
        ? null
        : {
            inputType: token.type,
            inputName: tag!.tagName ?? null,
            tagStack: this.openElementNodes().map((el) =>
              defaultTreeAdapter.getTagName(el).toLowerCase(),
            ),
            initial: this.insertionMode === InsertionMode.INITIAL,
          },
    });
  }

  private lineAt(offset: number): number {
    const endsLine = (i: number) =>
      this.input[i] === "\n" || (this.input[i] === "\r" && this.input[i + 1] !== "\n");
    let [i, line] = this.linePosition;
    while (i < offset) if (endsLine(i++)) line++;
    while (i > offset) if (endsLine(--i)) line--;
    this.linePosition = [i, line];
    return line;
  }

  override _err(token: Token.Token, code: ErrorCodes): void {
    if (this.maxErrors === 0) return;
    if (
      token.type === Token.TokenType.NULL_CHARACTER &&
      this.insertionMode === InsertionMode.IN_HEAD_NO_SCRIPT
    ) {
      return;
    }
    const startOffset = "chars" in token ? this.charOffsets.get(token)![0] : this.tokenStart;
    this.addError({ code, startOffset } as ParserError, token);
  }

  override onDoctype(token: Token.DoctypeToken): void {
    this.handleToken(token);
    if (!DOCTYPE_REPORTED_INSERTION_MODES.includes(this.insertionMode)) {
      this._err(token, "misplaced-doctype" as ErrorCodes);
    }
    super.onDoctype(token);
  }

  override onEof(token: Token.EOFToken): void {
    this.handleToken(token);
    token.location = this.tokenizer["currentToken"]?.location ?? token.location;
    if (this.insertionMode === InsertionMode.IN_FRAMESET) {
      if (this.openElements.currentTagId !== $.HTML) this.parserAddParseError(token);
    } else if (
      BODY_EOF_INSERTION_MODES.includes(this.insertionMode) &&
      this.tmplInsertionModeStack.length === 0 &&
      this.stackContainsNonclosableElement()
    ) {
      this._err(token, "eof-in-body" as ErrorCodes);
    }
    super.onEof(token);
  }

  private openElementNodes(): DefaultTreeAdapterMap["element"][] {
    const stack = this.openElements;
    const nodes: DefaultTreeAdapterMap["element"][] = [];
    for (let i = stack.stackTop; i >= 0; i = stack.slotBelow(i)) {
      nodes.push(stack.items[i] as DefaultTreeAdapterMap["element"]);
    }
    return nodes.reverse();
  }

  stackContainsNonclosableElement(): boolean {
    for (const node of this.openElementNodes()) {
      if (
        defaultTreeAdapter.getNamespaceURI(node) !== html.NS.HTML ||
        !NONCLOSABLE_TAGS.has(defaultTreeAdapter.getTagName(node))
      )
        return true;
    }
    return false;
  }

  override onComment(token: Token.CommentToken): void {
    super.onComment(this.handleToken(token));
  }

  override onWhitespaceCharacter(token: Token.CharacterToken): void {
    this.handleToken(token);
    if (this.isInCdata && this.currentNotInHTML) return this.handleCdata(token);
    if (this.skipNextNewLine && token.chars[0] === "\n") {
      const location = token.location!;
      location.startOffset += this.input.startsWith("\r\n", location.startOffset) ? 2 : 1;
    }
    this.handleInTemplateTable();
    super.onWhitespaceCharacter(token);
  }

  override onNullCharacter(token: Token.CharacterToken): void {
    const reprocessed = this.token === token;
    this.handleToken(token);
    if (!reprocessed && this.insertionMode === InsertionMode.INITIAL) this.token = null;
    else if (!reprocessed) {
      const stack = this.openElements;
      const inColumnGroup =
        this.insertionMode === InsertionMode.IN_COLUMN_GROUP && stack.currentTagId === $.COLGROUP;
      const anythingElseInTable =
        (inColumnGroup || TABLE_INSERTION_MODES.includes(this.insertionMode)) &&
        !TABLE_TEXT_NODE_TAGS.includes(stack.tagIDs[stack.stackTop - (inColumnGroup ? 1 : 0)]);
      if (this.tokenizer.inForeignNode) this.addCharacterErrors(token);
      else if (
        AFTER_BODY_INSERTION_MODES.includes(this.insertionMode) ||
        this.insertionMode === InsertionMode.IN_HEAD_NO_SCRIPT
      ) {
        this.addCharacterErrors(token, [2, 1]);
      } else this.addCharacterErrors(token, [anythingElseInTable ? 2 : 1]);
    }
    if (this.tokenizer.inForeignNode) {
      this.skipNextNewLine = false;
      token.chars = "\ufffd".repeat(token.chars.length);
      this._insertCharacters(token);
      return;
    }
    this.handleInTemplateTable();
    super.onNullCharacter(token);
  }

  private handleCdata(token: Token.CharacterToken): void {
    this.skipNextNewLine = false;
    this._insertCharacters(token);
    this.framesetOk = false;
  }

  override onCharacter(token: Token.CharacterToken): void {
    this.handleToken(token);
    if (this.isInCdata && this.currentNotInHTML) return this.handleCdata(token);
    if (!this.tokenizer.inForeignNode) {
      if (AFTER_BODY_INSERTION_MODES.includes(this.insertionMode)) {
        this.parserAddParseError(token);
      } else if (
        FRAMESET_INSERTION_MODES.includes(this.insertionMode) ||
        (this.insertionMode === InsertionMode.IN_COLUMN_GROUP &&
          this.openElements.currentTagId !== $.COLGROUP)
      ) {
        this.addCharacterErrors(token);
      }
    }
    this.handleInTemplateTable();
    super.onCharacter(token);
  }

  private handleInTemplateTable(): void {
    if (
      TABLE_INSERTION_MODES.includes(this.insertionMode) &&
      !this.currentNotInHTML &&
      this.openElements.currentTagId === $.TEMPLATE
    ) {
      this.pendingCharacterTokens.length = 0;
      this.hasNonWhitespacePendingCharacterToken = false;
      this.originalInsertionMode = this.insertionMode;
      this.insertionMode = InsertionMode.IN_TABLE_TEXT;
    }
  }

  override _insertCharacters(token: Token.CharacterToken): void {
    if (this._shouldFosterParentOnInsertion()) {
      super._insertCharacters(token);
      const { parent, beforeElement } = this._findFosterParentingLocation();
      const { childNodes } = parent;
      const end = beforeElement ? childNodes.lastIndexOf(beforeElement) : childNodes.length;
      (childNodes[end - 1] as GumboNode & Partial<StartPos>).startLine ??= this.lineAt(
        token.location!.startOffset,
      );
      return;
    }
    const siblings = this.openElements.currentTmplContentOrNode.childNodes;
    const buffered = siblings.at(-1);
    const type = buffered && isCdataNode(buffered) ? CDATA_NODE_NAME : "#text";
    if (type === CDATA_NODE_NAME) Object.assign(buffered!, { nodeName: "#text" });
    super._insertCharacters(token);
    let nodeName = type;
    if (token.type === Token.TokenType.CHARACTER) nodeName = "#text";
    if (this.isInCdata && token.type !== Token.TokenType.NULL_CHARACTER) nodeName = CDATA_NODE_NAME;
    const textNode = siblings.at(-1)! as GumboNode & Partial<StartPos>;
    textNode.startLine ??= this.lineAt(token.location!.startOffset);
    if (nodeName !== "#text") Object.assign(textNode, { nodeName });
  }

  override onStartTag(token: Token.TagToken): void {
    super.onStartTag(this.handleToken(token));
  }

  override _processStartTag(token: Token.TagToken): void {
    if (
      this.shouldProcessStartTagTokenInForeignContent(token) &&
      foreignContent.causesExit(token)
    ) {
      this.parserAddParseError(token);
    }
    super._processStartTag(token);
  }

  override _reconstructActiveFormattingElements(): void {
    const token = this.token!;
    if (
      token.type === Token.TokenType.END_TAG &&
      token.tagID === $.BR &&
      this.errCount === this.endTagErrCount
    ) {
      this.parserAddParseError(token);
    }
    super._reconstructActiveFormattingElements();
  }

  override _insertFakeElement(tagName: string, tagID: number): void {
    if (tagID === $.P) this.parserAddParseError();
    super._insertFakeElement(tagName, tagID);
    if (tagID === $.BODY) this.handleInBody(this.token!);
  }

  override _startTagOutsideForeignContent(token: Token.TagToken): void {
    const insertionMode = this.insertionMode;
    const tableTag = TABLE_SECTION_TAGS.includes(token.tagID);
    if (AFTER_BODY_INSERTION_MODES.includes(insertionMode)) {
      if (token.tagID !== $.HTML) this.parserAddParseError(token);
      this.handleInBody(token);
    } else if (
      insertionMode === InsertionMode.IN_BODY ||
      (IN_BODY_INSERTION_MODES.includes(insertionMode) && !tableTag)
    ) {
      this.handleInBody(token);
    } else if (token.tagID === $.HTML) {
      if (HTML_IN_BODY_INSERTION_MODES.includes(insertionMode)) this.parserAddParseError(token);
    } else if (FRAMESET_INSERTION_MODES.includes(insertionMode)) {
      if (
        token.tagID !== $.NOFRAMES &&
        (insertionMode !== InsertionMode.IN_FRAMESET ||
          (token.tagID !== $.FRAMESET && token.tagID !== $.FRAME))
      ) {
        this.parserAddParseError(token);
      }
    } else if (insertionMode === InsertionMode.IN_COLUMN_GROUP) {
      if (
        token.tagID !== $.COL &&
        token.tagID !== $.TEMPLATE &&
        this.openElements.currentTagId !== $.COLGROUP
      ) {
        this.parserAddParseError(token);
      }
    } else if (SELECT_INSERTION_MODES.includes(insertionMode)) {
      if (
        insertionMode === InsertionMode.IN_SELECT_IN_TABLE &&
        (token.tagID === $.TABLE ||
          (tableTag && token.tagID !== $.COL && token.tagID !== $.COLGROUP))
          ? true
          : !SELECT_OWN_TAGS.includes(token.tagID)
      ) {
        this.parserAddParseError(token);
      }
    } else if (
      TABLE_INSERTION_MODES.includes(insertionMode) &&
      (token.tagID === $.FORM ||
        (token.tagID === $.INPUT &&
          token.attrs.some(
            (attr) => attr.name === "type" && attr.value.toLowerCase() === "hidden",
          )))
    ) {
      this.parserAddParseError(token);
    }
    super._startTagOutsideForeignContent(token);
  }

  override onEndTag(token: Token.TagToken): void {
    this.handleToken(token);
    if (this.currentNotInHTML) {
      const node = this.openElements.current as DefaultTreeAdapterMap["element"];
      if (
        token.tagID === $.P ||
        token.tagID === $.BR ||
        defaultTreeAdapter.getTagName(node).toLowerCase() !== token.tagName
      ) {
        this.parserAddParseError(token);
      }
      if (token.tagID !== $.P && token.tagID !== $.BR && this.closesNoForeignElement(token)) return;
    }
    super.onEndTag(token);
  }

  private closesNoForeignElement(token: Token.TagToken): boolean {
    const stack = this.openElements;
    let i = stack.stackTop;
    while (i > 0) {
      const node = stack.items[i] as DefaultTreeAdapterMap["element"];
      if (defaultTreeAdapter.getTagName(node).toLowerCase() === token.tagName) return false;
      i = stack.slotBelow(i);
      if (
        defaultTreeAdapter.getNamespaceURI(stack.items[i] as DefaultTreeAdapterMap["element"]) ===
        html.NS.HTML
      ) {
        break;
      }
    }
    return i === 0;
  }

  override _endTagOutsideForeignContent(token: Token.TagToken): void {
    let insertionMode = this.insertionMode;
    if (
      insertionMode === InsertionMode.IN_ROW &&
      (token.tagID === $.TBODY || token.tagID === $.TFOOT || token.tagID === $.THEAD) &&
      !this.openElements.hasInTableScope(token.tagID)
    ) {
      return;
    }
    if (
      AFTER_BODY_INSERTION_MODES.includes(insertionMode) &&
      (token.tagID !== $.HTML || insertionMode === InsertionMode.AFTER_AFTER_BODY)
    ) {
      this.parserAddParseError(token);
      if (this.currentNotInHTML) this.parserAddParseError(token);
      this.handleInBody(token);
      insertionMode = InsertionMode.IN_BODY;
    } else if (
      insertionMode === InsertionMode.IN_BODY ||
      (IN_BODY_INSERTION_MODES.includes(insertionMode) && !CELL_OWN_TAGS.includes(token.tagID))
    ) {
      this.handleInBody(token);
    } else if (
      insertionMode === InsertionMode.IN_SELECT_IN_TABLE &&
      (token.tagID === $.TABLE || TABLE_SECTION_TAGS.includes(token.tagID)) &&
      this.openElements.hasInTableScope(token.tagID)
    ) {
      this.parserAddParseError(token);
    }
    const stackTop = this.openElements.stackTop;
    const current = this.openElements.current;
    this.endTagErrCount = this.errCount;
    super._endTagOutsideForeignContent(token);
    if (
      token.tagID === $.HTML &&
      (insertionMode === InsertionMode.IN_BODY || insertionMode === InsertionMode.AFTER_HEAD) &&
      AFTER_BODY_INSERTION_MODES.includes(this.insertionMode)
    ) {
      if (this.currentNotInHTML) this.parserAddParseError(token);
      if (this.fragmentContext) this.parserAddParseError(token);
    }
    if (
      this.errCount === this.endTagErrCount &&
      (token.tagName === "br" ||
        (this.insertionMode === insertionMode &&
          this.openElements.stackTop === stackTop &&
          this.openElements.current === current))
    ) {
      this._err(token, "end-tag-without-matching-open-element" as ErrorCodes);
    }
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
    onParseError: options.maxErrors === 0 ? null : (err) => parser!.addTokenizerError(err),
  }).setInput(input, options.maxAttributes, options.maxErrors, options.maxTreeDepth);
  parser.tokenizer.write(input, true);
  const output = parser.document;
  const doctype = output.childNodes.find((node) => defaultTreeAdapter.isDocumentTypeNode(node));
  const doc = doctype
    ? newHtmlDoc(doctype.name, doctype.systemId || null, doctype.publicId || null)
    : newHtmlDoc(null, null, null);
  try {
    buildTree(doc, doc, output);
  } catch (error) {
    Nokogiri.LibXml2!.xmlFreeDoc(doc);
    throw error;
  }
  const rdoc = nokoXmlDocumentWrap(klass, doc);

  rdoc._url = url;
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
  const dtd = doc.internalSubset;
  const docQuirksMode = doc.quirksMode;
  let quirksMode: number;
  if (ctx === null || typeof ctx === "string" || docQuirksMode == null) {
    quirksMode = HTML5.QuirksMode.NO_QUIRKS;
  } else if (dtd === null) {
    quirksMode = HTML5.QuirksMode.QUIRKS;
  } else {
    quirksMode = computeQuirksMode(dtd.name, dtd.externalId, dtd.systemId);
  }

  let maxTreeDepth = options.maxTreeDepth ?? DEFAULT_MAX_TREE_DEPTH;
  if (maxTreeDepth >= 0) maxTreeDepth++;

  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  let parser: GumboParser | null = null;
  parser = (
    GumboParser.getFragmentParser<DefaultTreeAdapterMap>(ctxElement, {
      scriptingEnabled:
        options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false,
      onParseError: maxErrors === 0 ? null : (err) => parser!.addTokenizerError(err),
    }) as GumboParser
  ).setInput(tags, options.maxAttributes ?? DEFAULT_MAX_ATTRIBUTES, maxErrors, maxTreeDepth);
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

  buildTree(
    doc.pointerId,
    docFragment.pointerId,
    defaultTreeAdapter.getFirstChild(parser.document)!,
  );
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

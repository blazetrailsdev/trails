import { defaultTreeAdapter, html, type DefaultTreeAdapterMap } from "parse5";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import type { Readable } from "../readable.js";
import type { Node } from "./node.js";
import { Node as XmlNode } from "../xml/node.js";
import { childNodes } from "../xml/node/parse5.js";
import { DocumentFragment } from "./document-fragment.js";
import { HTML5 } from "../namespaces.js";
import { XPathVisitor } from "../css/xpath-visitor.js";
import { Document as XmlDocument } from "../xml/document.js";
import type { SyntaxError } from "../xml/syntax-error.js";
import { Gumbo } from "../gumbo.js";

type Parse5Document = DefaultTreeAdapterMap["document"];

export const QuirksMode = {
  NO_QUIRKS: 0,
  QUIRKS: 1,
  LIMITED_QUIRKS: 2,
} as const;

/** @noRailsEquivalent CONVERGEABLE html5-document-extends-xml-document-chain */
export class Document extends XmlNode {
  declare document: Document;
  declare decorators: XmlDocument["decorators"];
  declare decorate: XmlDocument["decorate"];
  declare collectNamespaces: XmlDocument["collectNamespaces"];

  static readonly IMPLIED_XPATH_CONTEXTS: readonly string[] = ["//"];
  static readonly NCNAME_START_CHAR = "A-Za-z_";
  static readonly NCNAME_CHAR = `${Document.NCNAME_START_CHAR}\\-\\.0-9`;
  static readonly NCNAME_RE = new RegExp(
    `^xmlns(?::([${Document.NCNAME_START_CHAR}][${Document.NCNAME_CHAR}]*))?$`,
  );

  errors: SyntaxError[] = [];
  url: string | null = null;
  encoding: string | null = null;
  quirksMode: number | null = null;
  /** @internal */
  parseNoscriptContentAsText: boolean | null = null;

  constructor(uri: string | null = null, externalId: string | null = null) {
    let doc = _wrappedCDocument;
    _wrappedCDocument = null;
    if (doc === null) {
      doc = htmlNewDoc(uri ?? null, externalId ?? null);
    }
    super(doc);
    this.document = this;
  }

  static parse(
    stringOrIo: string | Readable | null = null,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
    block?: (options: Record<string, unknown>) => void,
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (block) block(options);
    if (stringOrIo == null) stringOrIo = "";

    if (typeof stringOrIo === "string") encoding ??= "UTF-8";

    if (rbObjRespondTo(stringOrIo, "read") && rbObjRespondTo(stringOrIo, "path")) {
      url ??= (stringOrIo as unknown as { path: string }).path;
    }
    if (!(rbObjRespondTo(stringOrIo, "read") || rbObjRespondTo(stringOrIo, "toStr"))) {
      throw new ArgumentError("not a string or IO object");
    }

    return this.doParse(stringOrIo, url, encoding, options);
  }

  static readIo(
    io: Readable,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (!rbObjRespondTo(io, "read")) {
      throw new ArgumentError("io object doesn't respond to :read");
    }

    return this.doParse(io, url, encoding, options);
  }

  static readMemory(
    string: string,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (!rbObjRespondTo(string, "toStr")) {
      throw new ArgumentError("string object doesn't respond to :to_str");
    }

    return this.doParse(string, url, encoding, options);
  }

  /** @internal */
  private static doParse(
    stringOrIo: string | Readable,
    url: string | null,
    encoding: string | null,
    options: Record<string, unknown>,
  ): Document {
    options = { ...options };
    const string = HTML5.readAndEncode(stringOrIo, encoding);

    if (options.maxAttributes == null || options.maxAttributes === false) {
      options.maxAttributes = Gumbo.DEFAULT_MAX_ATTRIBUTES;
    }
    if (options.maxErrors == null || options.maxErrors === false) {
      const maxParseErrors = options.maxParseErrors;
      delete options.maxParseErrors;
      options.maxErrors =
        maxParseErrors == null || maxParseErrors === false
          ? Gumbo.DEFAULT_MAX_ERRORS
          : maxParseErrors;
    }
    if (options.maxTreeDepth == null || options.maxTreeDepth === false) {
      options.maxTreeDepth = Gumbo.DEFAULT_MAX_TREE_DEPTH;
    }

    const noscriptContentAsText =
      options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false;

    const doc = Gumbo.parse(string, url, this, options as Parameters<typeof Gumbo.parse>[3]);
    doc.encoding = "UTF-8";
    doc.parseNoscriptContentAsText = noscriptContentAsText;
    return doc;
  }

  get root(): Node | null {
    const root = childNodes(this._node as unknown as Parse5Document, this).find((node) =>
      node.isElement(),
    );
    return root ?? null;
  }

  dup(level = 1): Document {
    const copy = nokoXmlDocumentWrap(
      this.constructor as typeof Document,
      super.dup(level)._node as unknown as Parse5Document,
    );
    copy.url = this.url;
    copy.encoding = this.encoding;
    return copy;
  }

  createElement(name: string, ...contentsOrAttrs: unknown[]): Node {
    const block = rbBlockGivenP(contentsOrAttrs.at(-1))
      ? (contentsOrAttrs.pop() as (node: Node) => void)
      : undefined;
    const elm = new XmlNode(defaultTreeAdapter.createElement(name, html.NS.HTML, []), this) as Node;
    if (block) block(elm);
    for (const arg of contentsOrAttrs) {
      if (arg !== null && typeof arg === "object") {
        for (const [k, v] of Object.entries(arg)) {
          const key = String(k);
          const match = Document.NCNAME_RE.exec(key);
          if (match !== null) {
            const nsName = match[1] ?? null;
            elm.addNamespaceDefinition(nsName, v as string);
          } else {
            elm.set(String(k), String(v));
          }
        }
      } else {
        elm.content = arg;
      }
    }
    const ns = elm.namespaceDefinitions.find((n) => n.prefix == null || n.prefix === "");
    if (ns !== undefined) {
      elm.namespace = ns;
    }
    return elm;
  }

  fragment(markup: string | null = null): DocumentFragment {
    return new DocumentFragment(this, markup);
  }

  createTextNode(string: string): Node {
    return new XmlNode(
      { nodeName: "#text", value: string, parentNode: null } as unknown as Node["_node"],
      this,
    ) as Node;
  }

  createCdata(string: string): Node {
    return new XmlNode(
      { nodeName: "#cdata-section", value: string, parentNode: null } as unknown as Node["_node"],
      this,
    ) as Node;
  }

  xpathDoctype(): XPathVisitor["doctype"] {
    return XPathVisitor.DoctypeConfig.HTML5;
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-html4-document */
  get metaEncoding(): string | null {
    let meta: Node | null | undefined;
    if ((meta = this.atXpath("//meta[@charset]") as Node | null)) {
      return meta.get("charset") ?? null;
    } else if ((meta = this.metaContentType())) {
      return /charset\s*=\s*([\w-]+)/i.exec(meta.get("content") ?? "")?.[1] ?? null;
    }
    return null;
  }

  /** @internal */
  private metaContentType(): Node | undefined {
    return (this.xpath("//meta[@http-equiv and boolean(@content)]") as unknown as Node[]).find(
      (node) => /^Content-Type$/i.test(node.get("http-equiv") ?? ""),
    );
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
let _wrappedCDocument: Parse5Document | null = null;

/** @internal */
export function nokoXmlDocumentWrap(klass: typeof Document, cDocument: Parse5Document): Document {
  _wrappedCDocument = cDocument;
  try {
    return new klass();
  } finally {
    _wrappedCDocument = null;
  }
}

/** @internal */
function htmlNewDoc(uri: string | null, externalId: string | null): Parse5Document {
  if (uri === null && externalId === null) {
    return htmlNewDocNoDtD(
      "http://www.w3.org/TR/REC-html40/loose.dtd",
      "-//W3C//DTD HTML 4.0 Transitional//EN",
    );
  }
  return htmlNewDocNoDtD(uri, externalId);
}

/** @internal */
function htmlNewDocNoDtD(uri: string | null, externalId: string | null): Parse5Document {
  const cur = defaultTreeAdapter.createDocument();
  if (externalId !== null || uri !== null) {
    defaultTreeAdapter.setDocumentType(cur, "html", externalId ?? "", uri ?? "");
  }
  return cur;
}

Document.prototype.decorators = XmlDocument.prototype.decorators;
Document.prototype.decorate = XmlDocument.prototype.decorate;
Document.prototype.collectNamespaces = XmlDocument.prototype.collectNamespaces;

HTML5.Document = Document;
HTML5.QuirksMode = QuirksMode;

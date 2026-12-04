import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  Parser,
  TokenizerMode,
  defaultTreeAdapter,
  html,
  type DefaultTreeAdapterMap,
} from "parse5";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbBuiltinClassName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { HTML5, Nokogiri, XML } from "./namespaces.js";
import { SyntaxError } from "./xml/syntax-error.js";

import { type Document, nokoXmlDocumentWrap } from "./html5/document.js";
import type { DocumentFragment } from "./html5/document-fragment.js";
import type { Document } from "./html5/document.js";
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

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-max-attributes-counts-before-dedup
 */
function performParse(
  root: DefaultTreeAdapterMap["parentNode"],
  maxAttributes: number,
  maxTreeDepth: number,
): void {
  const stack: [DefaultTreeAdapterMap["childNode"], number][] = [];
  const pushChildren = (parent: DefaultTreeAdapterMap["parentNode"], depth: number) => {
    const children = defaultTreeAdapter.getChildNodes(parent);
    for (let i = children.length - 1; i >= 0; i--) stack.push([children[i], depth]);
  };
  pushChildren(root, 1);
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    if (!defaultTreeAdapter.isElementNode(node)) continue;
    if (maxAttributes >= 0 && node.attrs.length > maxAttributes) {
      throw new ArgumentError("Attributes per element limit exceeded");
    }
    if (maxTreeDepth >= 0 && depth > maxTreeDepth) {
      throw new ArgumentError("Document tree depth limit exceeded");
    }
    pushChildren("content" in node ? node.content : node, depth + 1);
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
  const maxErrors = options.maxErrors;
  const rerrors: SyntaxError[] = [];
  const output = Parser.parse<DefaultTreeAdapterMap>(input, {
    scriptingEnabled:
      options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false,
    onParseError: (err) => {
      if (maxErrors < 0 || rerrors.length < maxErrors) {
        const { startLine: line, startCol: column } = err;
        rerrors.push(
          /** @missingRailsCall gumbo_caret_diagnostic_to_string — CONVERGEABLE nokogiri-gumbo-caret-diagnostic-messages */
          Object.assign(new SyntaxError(err.code), {
            domain: 1,
            code: 1,
            level: 2,
            file: url,
            line,
            str1: err.code,
            str2: null,
            str3: null,
            int1: 0,
            column,
          }),
        );
      }
    },
  });
  performParse(output, options.maxAttributes, options.maxTreeDepth);
  const rdoc = nokoXmlDocumentWrap(klass, output);
  buildTree(rdoc, output);

  rdoc.url = url;
  rdoc.quirksMode = {
    [html.DOCUMENT_MODE.NO_QUIRKS]: HTML5.QuirksMode.NO_QUIRKS,
    [html.DOCUMENT_MODE.QUIRKS]: HTML5.QuirksMode.QUIRKS,
    [html.DOCUMENT_MODE.LIMITED_QUIRKS]: HTML5.QuirksMode.LIMITED_QUIRKS,
  }[defaultTreeAdapter.getDocumentMode(output)];
  if (rerrors.length > 0) rdoc.errors = rerrors;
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

  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  const rerrors: SyntaxError[] = [];
  const parser = Parser.getFragmentParser<DefaultTreeAdapterMap>(ctxElement, {
    scriptingEnabled:
      options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false,
    onParseError: (err) => {
      if (maxErrors < 0 || rerrors.length < maxErrors) {
        const { startLine: line, startCol: column } = err;
        rerrors.push(
          Object.assign(new SyntaxError(err.code), { level: 2, line, column, file: "#fragment" }),
        );
      }
    },
  });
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
  performParse(
    docFragment._node,
    options.maxAttributes ?? DEFAULT_MAX_ATTRIBUTES,
    options.maxTreeDepth ?? DEFAULT_MAX_TREE_DEPTH,
  );

  buildTree(doc, docFragment._node);
  docFragment.quirksMode = quirksMode;
  if (rerrors.length > 0) docFragment.errors = rerrors;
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

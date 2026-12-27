import { defaultTreeAdapter, html, type DefaultTreeAdapterMap } from "parse5";

import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";

import { HTML5, XML } from "../../namespaces.js";
import type { Node as Html5Node } from "../../html5/node.js";
import type { Attr } from "../attr.js";
import type { DTD } from "../dtd.js";
import { Namespace } from "../namespace.js";
import { nokoXmlNodeSetWrap, NodeSet } from "../node-set.js";
import { nokoXmlNodeWrap, type Node as XmlNode } from "../node.js";
import { SaveOptions } from "./save-options.js";

type Parse5Node = DefaultTreeAdapterMap["childNode"];
type Parse5Parent = DefaultTreeAdapterMap["parentNode"];
type Parse5Attr = DefaultTreeAdapterMap["element"]["attrs"][number];

const pointerIds = new WeakMap<object, number>();
let lastPointerId = 0;

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function parse5PointerId(node: object): number {
  let id = pointerIds.get(node);
  if (id === undefined) pointerIds.set(node, (id = ++lastPointerId));
  return id;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree
 */
export function isParse5Node(node: unknown): node is Parse5Node {
  return !Object.hasOwn(node as object, "_nodePtr");
}

function _p5(node: Pick<XmlNode, "_node">): Parse5Node {
  return node._node as Parse5Node;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function type(this: Pick<XmlNode, "_node">): number {
  const node = _p5(this);
  if (!("nodeName" in node)) return XML.Node.ATTRIBUTE_NODE;
  if (node.nodeName === "#text") return XML.Node.TEXT_NODE;
  if (node.nodeName === "#comment") return XML.Node.COMMENT_NODE;
  if (node.nodeName === "#cdata-section") return XML.Node.CDATA_SECTION_NODE;
  if ("tagName" in node) return XML.Node.ELEMENT_NODE;
  const nodeName: string = node.nodeName;
  if (nodeName === "#document") return XML.Node.HTML_DOCUMENT_NODE;
  if (nodeName === "#document-fragment") return XML.Node.DOCUMENT_FRAG_NODE;
  if (nodeName === "#documentType") return XML.Node.DTD_NODE;
  return 0;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function copyDoc(
  doc: DefaultTreeAdapterMap["document"],
  recursive: number,
): DefaultTreeAdapterMap["document"] {
  return _cloneNode(doc, recursive === 0 ? 0 : 1);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function c14nExecute(): never {
  throw new NotImplementedError("xmlC14NExecute");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function parseInNodeContext(): never {
  throw new NotImplementedError("xmlParseInNodeContext");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function cmpNodes(): never {
  throw new NotImplementedError("xmlXPathCmpNodes");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function xincludeProcessTreeFlags(): never {
  throw new NotImplementedError("xmlXIncludeProcessTreeFlags");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addDocEntity(): never {
  throw new NotImplementedError("xmlAddDocEntity");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function getIntSubset(this: XmlNode): DTD | null {
  const doc = (this.document as XmlNode)._node as Parse5Parent;
  const dtd = doc.childNodes.find((node) => defaultTreeAdapter.isDocumentTypeNode(node));
  return dtd ? (nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function removeNamespaces(): never {
  throw new NotImplementedError("remove_namespaces!");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function createIntSubset(
  this: XmlNode,
  name: string | null,
  externalId: string | null,
  systemId: string | null,
): DTD {
  if (getIntSubset.call(this)) throw new RuntimeError("Document already has an internal subset");

  const doc = (this.document as XmlNode)._node as unknown as DefaultTreeAdapterMap["document"];
  defaultTreeAdapter.setDocumentType(doc, name ?? "", externalId ?? "", systemId ?? "");
  const dtd = doc.childNodes.pop()!;
  doc.childNodes.unshift(dtd);
  return nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newDtd(): never {
  throw new NotImplementedError("xmlNewDtd");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function getDocEncoding(doc: object): string | null {
  return (doc as { encoding?: string }).encoding ?? null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function setDocEncoding(doc: object, encoding: string): void {
  Object.assign(doc, { encoding });
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function encodeSpecialChars(string: string): string {
  return string
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r/g, "&#13;");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newDocPI(): never {
  throw new NotImplementedError("xmlNewDocPI");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newDocNode(name: string): Parse5Node {
  return defaultTreeAdapter.createElement(name, html.NS.HTML, []);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newDocText(content: string): Parse5Node {
  return defaultTreeAdapter.createTextNode(content);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newCDataBlock(content: string): Parse5Node {
  return { ...defaultTreeAdapter.createTextNode(content), nodeName: "#cdata-section" as "#text" };
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function newDocComment(content: string): Parse5Node {
  return defaultTreeAdapter.createCommentNode(content);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function docGetRootElement(doc: Parse5Parent): DefaultTreeAdapterMap["element"] | null {
  return doc.childNodes.find((node) => defaultTreeAdapter.isElementNode(node)) ?? null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function docSetRootElement(this: XmlNode, rbNewRoot: XmlNode | null): void {
  const doc = this._node as Parse5Parent;
  const currentRoot = docGetRootElement(doc);
  if (currentRoot) defaultTreeAdapter.detachNode(currentRoot);
  if (rbNewRoot === null) return;

  let newRoot = _p5(rbNewRoot);
  if (rbNewRoot.document === this.document) defaultTreeAdapter.detachNode(newRoot);
  else newRoot = _cloneNode(newRoot, 1);
  defaultTreeAdapter.appendChild(doc, newRoot);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function name(this: XmlNode): string {
  const node = _p5(this);
  if (node.nodeName === "#text") return "text";
  if (node.nodeName === "#comment") return "comment";
  if (defaultTreeAdapter.isDocumentTypeNode(node)) return node.name;
  return node.nodeName;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function setName(this: XmlNode, newName: string): void {
  if (type.call(this) !== XML.Node.ELEMENT_NODE) return;
  Object.assign(_p5(this), { nodeName: newName, tagName: newName });
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function content(this: XmlNode): string {
  const node = _p5(this);
  if (node.nodeName === "#text") return (node as unknown as { value: string }).value;
  if (node.nodeName === "#comment") return (node as { data: string }).data;
  if (node.nodeName === "#cdata-section") return (node as unknown as { value: string }).value;
  return this.children
    .toA()
    .filter((child) => !child.isComment())
    .map((child) => child.content)
    .join("");
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function nativeContent(this: XmlNode, content: string): void {
  const node = _p5(this);
  if (!("childNodes" in node)) {
    (node as { value?: string; data?: string })["value" in node ? "value" : "data"] = content;
    return;
  }
  const string = content.replace(/&(amp|lt|gt|quot|#13);/g, (_m, e: string) =>
    e === "amp" ? "&" : e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : "\r",
  );
  for (const child of [...(node as Parse5Parent).childNodes]) {
    defaultTreeAdapter.detachNode(child);
  }
  defaultTreeAdapter.insertText(node, string);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function children(this: XmlNode): NodeSet {
  const node = _p5(this);
  if (!("childNodes" in node)) return new NodeSet(this.document);
  return nokoXmlNodeSetWrap(childNodes(node, this.document), this.document);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function docCopyNode(node: Parse5Node, level: number): Parse5Node {
  return _cloneNode(node, level);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function get(this: XmlNode, name: string): string | null {
  const attrs = (_p5(this) as { attrs?: Parse5Attr[] }).attrs ?? [];
  return attrs.find((attr) => attr.name === name)?.value ?? null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function set(this: XmlNode, name: unknown, value: unknown): void {
  const attrs = (_p5(this) as { attrs: Parse5Attr[] }).attrs;
  const attr = attrs.find((a) => a.name === String(name));
  if (attr) attr.value = String(value);
  else attrs.push({ name: String(name), value: String(value) });
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function nativeWriteTo(
  this: XmlNode,
  io: StringIO<string | Uint8Array>,
  encoding: string | null,
  indentString: string,
  options: number,
): StringIO<string | Uint8Array> {
  const format = (options & SaveOptions.FORMAT) !== 0;
  const xhtml = (options & SaveOptions.AS_XHTML) !== 0;
  const noEmpty = (options & SaveOptions.NO_EMPTY_TAGS) !== 0;
  const escape = (text: string, attr: boolean): string =>
    text.replace(attr ? /[&<"\n\r\t]/g : /[&<>\r]/g, (c) =>
      c === "&"
        ? "&amp;"
        : c === "<"
          ? "&lt;"
          : c === ">"
            ? "&gt;"
            : c === '"'
              ? "&quot;"
              : `&#${c.charCodeAt(0)};`,
    );
  const dump = (root: Parse5Node | Parse5Parent): string => {
    let out = "";
    const stack: Array<string | [Parse5Node | Parse5Parent, number]> = [[root, 0]];
    while (stack.length > 0) {
      const item = stack.pop()!;
      if (typeof item === "string") {
        out += item;
        continue;
      }
      const [node, level] = item;
      const n = node as {
        nodeName: string;
        tagName?: string;
        nsDef?: Namespace[];
        attrs?: Parse5Attr[];
        childNodes?: Parse5Node[];
        value?: string;
        data?: string;
        name?: string;
        content?: DefaultTreeAdapterMap["documentFragment"];
      };
      if (n.nodeName === "#text") {
        out += escape(n.value!, false);
        continue;
      }
      if (n.nodeName === "#comment") {
        out += `<!--${n.data}-->`;
        continue;
      }
      if (n.nodeName === "#documentType") {
        out += `<!DOCTYPE ${n.name}>`;
        continue;
      }
      if (n.nodeName === "#document" || n.nodeName === "#document-fragment") {
        if (n.nodeName === "#document" && (options & SaveOptions.NO_DECLARATION) === 0) {
          out += `<?xml version="1.0"${encoding ? ` encoding="${encoding}"` : ""}?>\n`;
        }
        for (let i = n.childNodes!.length - 1; i >= 0; i--) {
          stack.push("\n", [n.childNodes![i], 0]);
        }
        continue;
      }
      const attrs = n.attrs!.map(
        (a) => ` ${a.prefix ? `${a.prefix}:` : ""}${a.name}="${escape(a.value, true)}"`,
      );
      const children = n.content?.childNodes ?? n.childNodes!;
      const nsDef = (n.nsDef ?? []).map(
        (ns) => ` xmlns${ns.prefix ? `:${ns.prefix}` : ""}="${escape(ns.href, true)}"`,
      );
      out += `<${n.tagName}${nsDef.join("")}${attrs.join("")}`;
      if (children.length === 0) {
        if (xhtml && _VOID_ELEMENTS.has(n.tagName!)) {
          out += " />";
        } else {
          out += noEmpty || xhtml ? `></${n.tagName}>` : "/>";
        }
        continue;
      }
      out += ">";
      const indent = format && children.every((c) => c.nodeName !== "#text");
      if (indent) out += "\n";
      stack.push(`${indent ? indentString.repeat(level) : ""}</${n.tagName}>`);
      for (let i = children.length - 1; i >= 0; i--) {
        if (indent) stack.push("\n");
        stack.push([children[i], level + 1]);
        if (indent) stack.push(indentString.repeat(level + 1));
      }
    }
    return out;
  };
  const fallback = (c: string): string => `&#${c.codePointAt(0)};`;
  io.write(encode(dump(_p5(this)), encoding || "UTF-8", { fallback }));
  return io;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function htmlStandardSerialize(
  this: XmlNode,
  preserveNewline: boolean,
  parseNoscriptContentAsText: boolean | null,
): string {
  return _outputNode(_p5(this), preserveNewline, parseNoscriptContentAsText === true);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function attributeNodes(this: XmlNode): Attr[] {
  const node = _p5(this);
  const attrs = (node as { attrs?: Parse5Attr[] }).attrs ?? [];
  return attrs.map((attr) => new XML.Attr(attr, this.document, node as { attrs: Parse5Attr[] }));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function namespace(this: XmlNode): Namespace | null {
  const n = _p5(this) as {
    tagName?: string;
    namespaceURI?: string;
    ns?: Namespace | null;
  };
  if (n.ns !== undefined) return n.ns;
  if (n.namespaceURI === undefined || n.namespaceURI === "" || n.namespaceURI === _HTML_NS)
    return null;
  const colon = n.tagName?.indexOf(":") ?? -1;
  const prefix = colon > 0 ? n.tagName!.slice(0, colon) : null;
  const declared = this.namespaceScopes.find(
    (ns) => ns.prefix === prefix && ns.href === n.namespaceURI,
  );
  if (declared !== undefined) return declared;
  return null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function setNamespace(this: XmlNode, namespace: Namespace | null): void {
  Object.assign(_p5(this), { ns: namespace, namespaceURI: namespace?.href ?? _HTML_NS });
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addNamespaceDefinition(
  this: XmlNode,
  prefix: string | null,
  href: string,
): Namespace {
  let ns = this.namespaceDefinitions.find((n) => n.prefix === prefix);
  if (ns === undefined) {
    ns = new Namespace({ owner: this, prefix, href }, this.document);
    ((_p5(this) as { nsDef?: Namespace[] }).nsDef ??= []).push(ns);
  }
  if (prefix == null) setNamespace.call(this, ns);
  return ns;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function namespaceDefinitions(this: XmlNode): Namespace[] {
  const node = _p5(this);
  const attrs = (node as { attrs?: Parse5Attr[] }).attrs ?? [];
  const nsDef = (node as { nsDef?: Namespace[] }).nsDef ?? [];
  return nsDef.concat(
    attrs.flatMap((attr) => {
      const key = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
      const match = HTML5.Document.NCNAME_RE.exec(key);
      if (match === null) return [];
      return [
        new Namespace({ owner: this, prefix: match[1] ?? null, href: attr.value }, this.document),
      ];
    }),
  );
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function nextSibling(this: XmlNode): Html5Node | null {
  const node = _p5(this);
  const sibling = node.parentNode ? _nextSibling(node) : null;
  return sibling ? (nokoXmlNodeWrap(null, sibling, this.document) as Html5Node) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function previousSibling(this: XmlNode): Html5Node | null {
  const siblings = _p5(this).parentNode?.childNodes ?? [];
  const sibling = siblings[siblings.indexOf(_p5(this)) - 1];
  return sibling ? (nokoXmlNodeWrap(null, sibling, this.document) as Html5Node) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function child(this: XmlNode): XmlNode | null {
  const child = (_p5(this) as { childNodes?: Parse5Node[] }).childNodes?.[0];
  return child ? nokoXmlNodeWrap(null, child, this.document) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function parent(this: XmlNode): Html5Node | null {
  const parent = _p5(this).parentNode;
  return parent ? (nokoXmlNodeWrap(null, parent, this.document) as Html5Node) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addChildNode(this: XmlNode, node: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(node));
  defaultTreeAdapter.appendChild(_p5(this) as unknown as Parse5Parent, _p5(node));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addNextSiblingNode(this: XmlNode, node: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(node));
  if (_nextSibling(_p5(this)) === null) return addChildNode.call(this.parent!, node);
  defaultTreeAdapter.insertBefore(
    _p5(this).parentNode as Parse5Parent,
    _p5(node),
    _nextSibling(_p5(this)) as Parse5Node,
  );
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addPreviousSiblingNode(this: XmlNode, node: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(node));
  defaultTreeAdapter.insertBefore(_p5(this).parentNode as Parse5Parent, _p5(node), _p5(this));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function replaceNode(this: XmlNode, node: XmlNode): void {
  addPreviousSiblingNode.call(this, node);
  unlink.call(this);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function unlink(this: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(this));
}

const _VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function _cloneNode<T extends object>(node: T, level: number): T {
  const shallow = (n: object): Record<string, unknown> => {
    const copy: Record<string, unknown> = { ...n, parentNode: null };
    if ("attrs" in n) copy.attrs = (n.attrs as Parse5Attr[]).map((a) => ({ ...a }));
    if ("nsDef" in n) copy.nsDef = [...(n.nsDef as Namespace[])];
    if ("childNodes" in n) copy.childNodes = [];
    if ("content" in n && n.content) copy.content = shallow(n.content);
    return copy;
  };
  const root = shallow(node);
  if (level === 0 && "attrs" in root) root.attrs = [];
  if (level === 0) delete root.nsDef;
  if (level === 0 || level === 2) return root as T;
  const stack: Array<[object, Record<string, unknown>]> = [[node, root]];
  while (stack.length > 0) {
    const [src, copy] = stack.pop()!;
    if ("childNodes" in src) {
      copy.childNodes = (src.childNodes as Parse5Node[]).map((child) => {
        const c = shallow(child);
        c.parentNode = copy;
        stack.push([child, c]);
        return c;
      });
    }
    if ("content" in src && src.content) {
      stack.push([src.content, copy.content as Record<string, unknown>]);
    }
  }
  return root as T;
}

function _nextSibling(node: Parse5Node): Parse5Node | null {
  const siblings = (node.parentNode as Parse5Parent).childNodes;
  return siblings[siblings.indexOf(node) + 1] ?? null;
}

const _HTML_NS = "http://www.w3.org/1999/xhtml";

const _OUTPUT_VOID_ELEMENTS = new Set([
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const _UNESCAPED_TEXT_ELEMENTS = new Set([
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
]);

const _NOSCRIPT_ELEMENT = new Set(["noscript"]);

type _OutputNode = {
  nodeName: string;
  tagName?: string;
  namespaceURI?: string;
  ns?: Namespace | null;
  attrs?: Parse5Attr[];
  childNodes?: _OutputNode[];
  content?: _OutputNode;
  parentNode?: _OutputNode | null;
  value?: string;
  data?: string;
  name?: string;
};

function _children(node: _OutputNode): _OutputNode[] {
  return node.content?.childNodes ?? node.childNodes ?? [];
}

function _isOneOf(node: _OutputNode, tagnames: Set<string>): boolean {
  if (node.tagName == null) return false;
  if (node.ns != null) return false;
  if (node.namespaceURI != null && node.namespaceURI !== _HTML_NS) return false;
  return tagnames.has(node.tagName);
}

function _shouldPrependNewline(node: _OutputNode): boolean {
  const name = node.tagName;
  const child = _children(node)[0];
  if (!name || !child || (name !== "pre" && name !== "textarea" && name !== "listing")) {
    return false;
  }
  return child.nodeName === "#text" && !!child.value && child.value[0] === "\n";
}

function _outputEscapedString(start: string, attr: boolean): string {
  return start.replace(attr ? /[&\u00A0"<>]/g : /[&\u00A0<>]/g, (ch) =>
    ch === "&"
      ? "&amp;"
      : ch === "\u00A0"
        ? "&nbsp;"
        : ch === '"'
          ? "&quot;"
          : ch === "<"
            ? "&lt;"
            : "&gt;",
  );
}

function _outputAttrName(attr: Parse5Attr): string {
  const uri = attr.namespace;
  const name = attr.name;
  if (uri) {
    if (uri === "http://www.w3.org/XML/1998/namespace") return `xml:${name}`;
    if (uri === "http://www.w3.org/2000/xmlns/") return name === "xmlns" ? name : `xmlns:${name}`;
    if (uri === "http://www.w3.org/1999/xlink") return `xlink:${name}`;
    if (attr.prefix) return `${attr.prefix}:${name}`;
  }
  return name;
}

function _outputNode(
  root: _OutputNode,
  preserveNewline: boolean,
  scriptingEnabled: boolean,
): string {
  let out = "";
  const stack: Array<_OutputNode | string> = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (typeof node === "string") {
      out += node;
      continue;
    }
    switch (node.nodeName) {
      case "#text":
        if (
          node.parentNode &&
          (_isOneOf(node.parentNode, _UNESCAPED_TEXT_ELEMENTS) ||
            (scriptingEnabled && _isOneOf(node.parentNode, _NOSCRIPT_ELEMENT)))
        ) {
          out += node.value!;
        } else {
          out += _outputEscapedString(node.value!, false);
        }
        break;
      case "#cdata-section":
        out += `<![CDATA[${node.value}]]>`;
        break;
      case "#comment":
        out += `<!--${node.data}-->`;
        break;
      case "#documentType":
        out += `<!DOCTYPE ${node.name}>`;
        break;
      case "#document":
      case "#document-fragment": {
        const children = [..._children(node)];
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
        break;
      }
      default: {
        if (node.tagName === undefined) {
          throw new RuntimeError(
            `Unsupported document node (${node.nodeName}); this is a bug in Nokogiri`,
          );
        }
        out += `<${node.tagName}`;
        for (const attr of node.attrs ?? []) {
          out += ` ${_outputAttrName(attr)}="${_outputEscapedString(attr.value, true)}"`;
        }
        out += ">";
        if (!_isOneOf(node, _OUTPUT_VOID_ELEMENTS)) {
          if (preserveNewline && _shouldPrependNewline(node)) out += "\n";
          stack.push(`</${node.tagName}>`);
          const children = [..._children(node)];
          for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
        }
      }
    }
  }
  return out;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function childNodes(parent: Parse5Parent, document: unknown = null): Html5Node[] {
  const content = (parent as { content?: Parse5Parent }).content;
  const nodes = ((content ?? parent) as { childNodes?: Parse5Node[] }).childNodes ?? [];
  return nodes.map((node) => nokoXmlNodeWrap(null, node, document) as Html5Node);
}

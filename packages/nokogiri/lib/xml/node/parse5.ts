import { defaultTreeAdapter, type DefaultTreeAdapterMap } from "parse5";

import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";

import { HTML5, XML } from "../../namespaces.js";
import type { Node as Html5Node } from "../../html5/node.js";
import type { Attr } from "../attr.js";
import { Namespace } from "../namespace.js";
import { NodeSet } from "../node-set.js";
import type { Node as XmlNode } from "../node.js";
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

function _p5(node: XmlNode): Parse5Node {
  return node._node as Parse5Node;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function type(this: XmlNode): number {
  const node = _p5(this);
  if (!("nodeName" in node)) return XML.Node.ATTRIBUTE_NODE;
  if (node.nodeName === "#text") return XML.Node.TEXT_NODE;
  if (node.nodeName === "#comment") return XML.Node.COMMENT_NODE;
  if (node.nodeName === "#cdata-section") return XML.Node.CDATA_SECTION_NODE;
  if ("tagName" in node) return XML.Node.ELEMENT_NODE;
  const nodeName: string = node.nodeName;
  if (nodeName === "#document") return XML.Node.HTML_DOCUMENT_NODE;
  if (nodeName === "#document-fragment") return XML.Node.DOCUMENT_FRAG_NODE;
  return 0;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function name(this: XmlNode): string {
  const node = _p5(this);
  if (node.nodeName === "#text") return "text";
  if (node.nodeName === "#comment") return "comment";
  return node.nodeName;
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
  defaultTreeAdapter.insertText(node as Parse5Parent, string);
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function children(this: XmlNode): NodeSet {
  const node = _p5(this);
  if (!("childNodes" in node)) return new NodeSet(this.document);
  return new NodeSet(this.document, childNodes(node, this.document));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function dup(this: XmlNode, level: number, newParentDoc: unknown): Html5Node {
  return new HTML5.Node(_cloneNode(_p5(this), level), newParentDoc);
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
  io: StringIO,
  encoding: string | null,
  indentString: string,
  options: number,
): StringIO {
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
  const dump = (node: Parse5Node | Parse5Parent, level: number): string => {
    const n = node as {
      nodeName: string;
      tagName?: string;
      attrs?: Parse5Attr[];
      childNodes?: Parse5Node[];
      value?: string;
      data?: string;
      name?: string;
      content?: DefaultTreeAdapterMap["documentFragment"];
    };
    if (n.nodeName === "#text") return escape(n.value!, false);
    if (n.nodeName === "#comment") return `<!--${n.data}-->`;
    if (n.nodeName === "#documentType") return `<!DOCTYPE ${n.name}>`;
    if (n.nodeName === "#document" || n.nodeName === "#document-fragment") {
      let out = "";
      if (n.nodeName === "#document" && (options & SaveOptions.NO_DECLARATION) === 0) {
        out += `<?xml version="1.0"${encoding ? ` encoding="${encoding}"` : ""}?>\n`;
      }
      for (const child of n.childNodes!) out += `${dump(child, 0)}\n`;
      return out;
    }
    const attrs = n.attrs!.map(
      (a) => ` ${a.prefix ? `${a.prefix}:` : ""}${a.name}="${escape(a.value, true)}"`,
    );
    const children = n.content?.childNodes ?? n.childNodes!;
    let out = `<${n.tagName}${attrs.join("")}`;
    if (children.length === 0) {
      if (xhtml && _VOID_ELEMENTS.has(n.tagName!)) {
        return `${out} />`;
      }
      return noEmpty || xhtml ? `${out}></${n.tagName}>` : `${out}/>`;
    }
    out += ">";
    const indent = format && children.every((c) => c.nodeName !== "#text");
    if (indent) out += "\n";
    for (const child of children) {
      if (indent) out += indentString.repeat(level + 1);
      out += dump(child, level + 1);
      if (indent) out += "\n";
    }
    if (indent) out += indentString.repeat(level);
    return `${out}</${n.tagName}>`;
  };
  io.write(dump(_p5(this), 0));
  return io;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function htmlStandardSerialize(
  this: XmlNode,
  preserveNewline: boolean,
  parseNoscriptContentAsText: boolean | null,
): string {
  return _outputNode(
    _p5(this) as unknown as _OutputNode,
    preserveNewline,
    parseNoscriptContentAsText === true,
  );
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function attributeNodes(this: XmlNode): Attr[] {
  const node = _p5(this);
  const attrs = (node as { attrs?: Parse5Attr[] }).attrs ?? [];
  return attrs.map((attr) => new XML.Attr(attr, this.document, node as { attrs: Parse5Attr[] }));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function namespace(this: XmlNode): Namespace | null {
  const n = _p5(this) as { tagName?: string; namespaceURI?: string; ns?: Namespace };
  if (n.ns !== undefined) return n.ns;
  if (n.namespaceURI === undefined || n.namespaceURI === "") return null;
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
  (_p5(this) as { namespaceURI: string }).namespaceURI = namespace?.href ?? "";
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addNamespaceDefinition(
  this: XmlNode,
  prefix: string | null,
  href: string,
): Namespace {
  let ns = this.namespaceDefinitions.find((n) => n.prefix === prefix);
  if (ns === undefined) {
    this.set(prefix == null ? "xmlns" : `xmlns:${prefix}`, href);
    ns = new Namespace({ owner: this as Html5Node, prefix, href }, this.document);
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
        new Namespace(
          { owner: this as Html5Node, prefix: match[1] ?? null, href: attr.value },
          this.document,
        ),
      ];
    }),
  );
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function nextSibling(this: XmlNode): Html5Node | null {
  const node = _p5(this);
  const sibling = node.parentNode ? _nextSibling(node) : null;
  return sibling ? new HTML5.Node(sibling, this.document) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function parent(this: XmlNode): Html5Node | null {
  const parent = _p5(this).parentNode;
  return parent ? new HTML5.Node(parent as unknown as Parse5Node, this.document) : null;
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addChildNode(this: XmlNode, node: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(node));
  defaultTreeAdapter.appendChild(_p5(this) as unknown as Parse5Parent, _p5(node));
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function addNextSiblingNode(this: XmlNode, node: XmlNode): void {
  defaultTreeAdapter.detachNode(_p5(node));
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
    if ("childNodes" in n) copy.childNodes = [];
    return copy;
  };
  const root = shallow(node);
  if (level <= 0) return root as T;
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
      const content = shallow(src.content as object);
      copy.content = content;
      stack.push([src.content as object, content]);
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
  node: _OutputNode,
  preserveNewline: boolean,
  scriptingEnabled: boolean,
): string {
  let out = "";
  switch (node.nodeName) {
    case "#text":
      if (
        node.parentNode &&
        (_isOneOf(node.parentNode, _UNESCAPED_TEXT_ELEMENTS) ||
          (scriptingEnabled && _isOneOf(node.parentNode, _NOSCRIPT_ELEMENT)))
      ) {
        return node.value!;
      }
      return _outputEscapedString(node.value!, false);
    case "#cdata-section":
      return `<![CDATA[${node.value}]]>`;
    case "#comment":
      return `<!--${node.data}-->`;
    case "#documentType":
      return `<!DOCTYPE ${node.name}>`;
    case "#document":
    case "#document-fragment":
      for (const child of _children(node))
        out += _outputNode(child, preserveNewline, scriptingEnabled);
      return out;
    default:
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
        for (const child of _children(node))
          out += _outputNode(child, preserveNewline, scriptingEnabled);
        out += `</${node.tagName}>`;
      }
      return out;
  }
}

/** @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
export function childNodes(parent: Parse5Parent, document: unknown = null): Html5Node[] {
  const content = (parent as { content?: Parse5Parent }).content;
  const nodes = ((content ?? parent) as { childNodes?: Parse5Node[] }).childNodes ?? [];
  return nodes.map((node) => new HTML5.Node(node, document));
}

import type {
  XmlAttribute as LibXmlAttribute,
  XmlNode as LibXmlNode,
  XmlTreeNode,
} from "libxml2-wasm";
import type { DefaultTreeAdapterMap, Token } from "parse5";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";

import { XML, Nokogiri } from "../namespaces.js";

import type { Node } from "../html5/node.js";
import type { Attr } from "./attr.js";
import type { DTD } from "./dtd.js";
import type { XmlDocument } from "./document.js";
import type { DocumentFragment } from "./document-fragment.js";
import { Namespace } from "./namespace.js";
import { NodeSet } from "./node-set.js";
import { SaveOptions } from "./node/save-options.js";
import * as Searchable from "./searchable.js";
import { ClassResolver } from "../class-resolver.js";

export interface AttrNode {
  nodeName: string;
  value: string;
  remove(): AttrNode;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- TS2425: a `declare css` property here conflicts with HTML5::DocumentFragment#css (html5/document_fragment.rb), a method; a class cannot declare a bodiless method.
export interface XmlNode {
  css(...args: unknown[]): NodeSet;
  atCss(...args: unknown[]): XmlNode | null;
  at(...args: unknown[]): XmlNode | null;
  search(...args: unknown[]): NodeSet;
  xpath(...args: unknown[]): NodeSet;
  atXpath(...args: unknown[]): XmlNode | null;
  relatedClass(className: string): unknown;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above.
export class XmlNode {
  static readonly ELEMENT_NODE = 1;
  static readonly ATTRIBUTE_NODE = 2;
  static readonly TEXT_NODE = 3;
  static readonly CDATA_SECTION_NODE = 4;
  static readonly ENTITY_REF_NODE = 5;
  static readonly PI_NODE = 7;
  static readonly COMMENT_NODE = 8;
  static readonly DOCUMENT_NODE = 9;
  static readonly DOCUMENT_FRAG_NODE = 11;
  static readonly HTML_DOCUMENT_NODE = 13;
  static readonly DTD_NODE = 14;
  static readonly ELEMENT_DECL = 15;
  static readonly ATTRIBUTE_DECL = 16;
  static readonly ENTITY_DECL = 17;
  static readonly NAMESPACE_DECL = 18;
  static readonly IMPLIED_XPATH_CONTEXTS: readonly string[] = [".//"];
  static readonly SaveOptions = SaveOptions;

  constructor(
    /**
     * @internal
     * @noRailsEquivalent PERMANENT
     */
    readonly _node: XmlTreeNode | LibXmlNode | DefaultTreeAdapterMap["node"] | Token.Attribute,
    public document: unknown = null,
  ) {
    if (document === null) return;
    let rbNodeCache = nodeCaches.get(document as object);
    if (rbNodeCache === undefined) nodeCaches.set(document as object, (rbNodeCache = new Map()));
    rbNodeCache.set(this.pointerId, this);
  }

  get pointerId(): number {
    return (this._node as unknown as { _nodePtr: number })._nodePtr;
  }

  get namespaces(): Record<string, string> {
    return this.namespaceScopes.reduce<Record<string, string>>((hash, ns) => {
      const prefix = ns.prefix;
      const key = prefix != null ? `xmlns:${prefix}` : "xmlns";
      hash[key] = ns.href;
      return hash;
    }, {});
  }

  get type(): number {
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.type(this.pointerId);
  }

  equals(other: unknown): boolean {
    if (other == null) return false;
    if (!(typeof other === "object" && "pointerId" in other)) return false;
    return this.pointerId === (other as XmlNode).pointerId;
  }

  decorateBang(): void {
    (this.document as XmlDocument).decorate(this);
  }

  addChild(nodeOrTags: unknown): XmlNode | NodeSet {
    const coerced = this.coerce(nodeOrTags);
    if (coerced instanceof NodeSet) {
      coerced.each((n) => this.addChildNodeAndReparentAttrs(n));
    } else {
      this.addChildNodeAndReparentAttrs(coerced);
    }
    return coerced;
  }

  prependChild(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): XmlNode | NodeSet {
    const first = this.children.first();
    if (first) {
      if (
        this.isDocument() &&
        !(
          nodeOrTags instanceof XmlNode &&
          (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
        )
      ) {
        throw new RuntimeError("Document already has a root node");
      }

      return first.addSibling("previous", nodeOrTags);
    } else {
      return this.addChild(nodeOrTags);
    }
  }

  wrap(nodeOrTags: unknown): this {
    let newParent: XmlNode | null;
    if (typeof nodeOrTags === "string") {
      const contextNode = (this.parent ?? this.document) as XmlNode;
      newParent = (contextNode.coerce(nodeOrTags) as NodeSet).first();
      if (newParent == null) {
        throw new RuntimeError(
          `Failed to parse '${nodeOrTags}' in the context of a '${contextNode.name}' element`,
        );
      }
    } else if (nodeOrTags instanceof XmlNode) {
      newParent = (nodeOrTags as XmlNode & { dup(): XmlNode }).dup();
    } else {
      throw new ArgumentError(
        `Requires a String or Node argument, and cannot accept a ${rbObjClassname(nodeOrTags)}`,
      );
    }

    if (this.parent) {
      this.addNextSibling(newParent);
    } else {
      newParent.unlink();
    }
    newParent.addChild(this);

    return this;
  }

  addPreviousSibling(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): XmlNode | NodeSet {
    if (
      this.parent?.isDocument() &&
      !(
        nodeOrTags instanceof XmlNode &&
        (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
      )
    ) {
      throw new ArgumentError("A document may not have multiple root nodes.");
    }

    return this.addSibling("previous", nodeOrTags);
  }

  addNextSibling(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): XmlNode | NodeSet {
    if (
      this.parent?.isDocument() &&
      !(
        nodeOrTags instanceof XmlNode &&
        (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
      )
    ) {
      throw new ArgumentError("A document may not have multiple root nodes.");
    }

    return this.addSibling("next", nodeOrTags);
  }

  before(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): this {
    this.addPreviousSibling(nodeOrTags);
    return this;
  }

  after(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): this {
    this.addNextSibling(nodeOrTags);
    return this;
  }

  replace(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): XmlNode | NodeSet {
    if (!this.parent) throw new RuntimeError("Cannot replace a node with no parent");

    if (this.isText()) {
      const replacee = (this.document as XmlDocument).createElement("dummy");
      this.addPreviousSiblingNode(replacee);
      this.unlink();
      return replacee.replace(nodeOrTags);
    }

    const coerced = this.parent.coerce(nodeOrTags);

    if (coerced instanceof NodeSet) {
      coerced.each((n) => this.addPreviousSibling(n));
      this.unlink();
    } else {
      this.replaceNode(coerced);
    }
    return coerced;
  }

  get nextSibling(): XmlNode | null {
    const sibling = Nokogiri.LibXml2!.XmlTreeCommonStruct.next(this.pointerId);
    if (!sibling) return null;

    return nokoXmlNodeWrap(null, sibling, this.document);
  }

  get next(): XmlNode | null {
    return this.nextSibling;
  }

  set next(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string) {
    this.addNextSibling(nodeOrTags);
  }

  remove(): this {
    return this.unlink();
  }

  innerText(): string {
    return this.content;
  }

  get elements(): NodeSet {
    return this.elementChildren;
  }

  get parent(): XmlNode | null {
    const cParent = Nokogiri.LibXml2!.XmlTreeCommonStruct.parent(this.pointerId);
    if (!cParent) return null;
    return nokoXmlNodeWrap(null, cParent, this.document);
  }

  set parent(parentNode: XmlNode | DocumentFragment) {
    parentNode.addChild(this);
  }

  get namespace(): Namespace | null {
    const libxml = Nokogiri.LibXml2!;
    if (this.type !== XmlNode.ELEMENT_NODE) return null;
    const cNamespace = libxml.XmlNodeStruct.namespace(this.pointerId);
    if (cNamespace) return nokoXmlNamespaceWrap(cNamespace, this.document);
    return null;
  }

  set namespace(ns: Namespace | null) {
    if (ns == null) {
      this.setNamespace(ns);
      return;
    }

    if (!(ns instanceof Namespace)) {
      throw new TypeError(`${rbObjClassname(ns)} can't be coerced into Nokogiri::XML::Namespace`);
    }
    if (ns.document !== this.document) {
      throw new ArgumentError("namespace must be declared on the same document");
    }

    this.setNamespace(ns);
  }

  get namespaceScopes(): Namespace[] {
    const scopes: Namespace[] = [];
    const seen = new Set<string | null>();
    for (const node of [this, ...this.ancestors().toA()]) {
      if (!node.isElement()) continue;
      for (const ns of node.namespaceDefinitions) {
        if (seen.has(ns.prefix)) continue;
        seen.add(ns.prefix);
        scopes.push(ns);
      }
    }
    return scopes;
  }

  get namespaceDefinitions(): Namespace[] {
    const libxml = Nokogiri.LibXml2!;
    const definitions: Namespace[] = [];
    if (this.type !== XmlNode.ELEMENT_NODE) return definitions;

    let cNamespace = libxml.XmlNodeStruct.nsDef(this.pointerId);
    if (!cNamespace) return definitions;

    while (cNamespace) {
      definitions.push(nokoXmlNamespaceWrap(cNamespace, this.document));
      cNamespace = libxml.XmlNsStruct.next(cNamespace);
    }

    return definitions;
  }

  addNamespaceDefinition(prefix: string | null, href: string): Namespace | null {
    const libxml = Nokogiri.LibXml2!;
    const cNode = this.pointerId;
    let element = cNode;

    let cNamespace = libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(cNode), cNode, prefix);

    if (!cNamespace) {
      if (this.type !== XmlNode.ELEMENT_NODE) {
        element = libxml.XmlTreeCommonStruct.parent(cNode);
      }
      cNamespace = libxml.xmlNewNs(element, href, prefix ?? undefined);
    }

    if (!cNamespace) return null;

    if (prefix == null || cNode !== element) {
      libxml.xmlSetNs(cNode, cNamespace);
    }

    return nokoXmlNamespaceWrap(cNamespace, this.document);
  }

  ancestors(selector: string | null = null): NodeSet {
    if (!("parent" in (this as object))) return new NodeSet(this.document);
    if (!this.parent) return new NodeSet(this.document);

    const parents: XmlNode[] = [this.parent];

    while ("parent" in parents.at(-1)!) {
      const ctxParent = parents.at(-1)!.parent;
      if (!ctxParent) break;

      parents.push(ctxParent);
    }

    if (selector === null) return new NodeSet(this.document, parents as Node[]);

    const root = parents.at(-1)!;
    const searchResults = root.search(selector);

    return new NodeSet(
      this.document,
      parents.filter((parent) =>
        searchResults.toA().some((result) => (result as XmlNode).equals(parent)),
      ) as Node[],
    );
  }

  /**
   * @missingRailsCall get — PERMANENT
   * @inventedArm xmlHasNsProp — CONVERGEABLE nokogiri-node-get-calls-xml-get-prop
   */
  get(name: string | null): string | null {
    if (name == null) return null;

    if (!(this._node instanceof Nokogiri.LibXml2!.XmlElement)) return null;
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    const attribute = String(name);
    let prop: number;

    const colon = attribute.indexOf(":");
    if (colon !== -1) {
      const prefix = attribute.slice(0, colon);
      const attrName = attribute.slice(colon + 1);

      const ns = libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(node), node, prefix);
      if (ns) {
        prop = libxml.xmlHasNsProp(node, attrName, libxml.XmlNsStruct.href(ns));
      } else {
        prop = libxml.xmlHasNsProp(node, attribute, null);
      }
    } else {
      prop = libxml.xmlHasNsProp(node, attribute, null);
    }

    if (!prop) return null;

    return (libxml.createNode(prop) as LibXmlAttribute).value;
  }

  attributeWithNs(name: string, namespace: string | null): Attr | null {
    const prop = Nokogiri.LibXml2!.xmlHasNsProp(this.pointerId, name, namespace);

    if (!prop) return null;
    return nokoXmlNodeWrap(null, prop, this.document) as Attr;
  }

  get internalSubset(): DTD | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlTreeCommonStruct.doc(node)) return null;

    const doc = libxml.XmlTreeCommonStruct.doc(node);
    const dtd = libxml.xmlGetIntSubset(doc);

    if (!dtd) return null;

    return nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD;
  }

  get path(): string {
    return Nokogiri.LibXml2!.xmlGetNodePath(this.pointerId) ?? "?";
  }

  isComment(): boolean {
    return this.type === XmlNode.COMMENT_NODE;
  }

  isProcessingInstruction(): boolean {
    return this.type === XmlNode.PI_NODE;
  }

  isXml(): boolean {
    return this.type === XmlNode.DOCUMENT_NODE;
  }

  isHtml(): boolean {
    return this.type === XmlNode.HTML_DOCUMENT_NODE;
  }

  isDocument(): boolean {
    return this.type === XmlNode.DOCUMENT_NODE || this.type === XmlNode.HTML_DOCUMENT_NODE;
  }

  isFragment(): boolean {
    return this.type === XmlNode.DOCUMENT_FRAG_NODE;
  }

  get name(): string | null {
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.name_(this.pointerId) || null;
  }

  isElement(): boolean {
    return this._node instanceof Nokogiri.LibXml2!.XmlElement;
  }

  isText(): boolean {
    return this._node instanceof Nokogiri.LibXml2!.XmlText;
  }

  isCdata(): boolean {
    return this._node instanceof Nokogiri.LibXml2!.XmlCData;
  }

  isBlank(): boolean {
    if (
      !(
        this._node instanceof Nokogiri.LibXml2!.XmlText ||
        this._node instanceof Nokogiri.LibXml2!.XmlCData
      )
    )
      return false;
    return /^[ \t\n\r]*$/.test(this.content);
  }

  get content(): string {
    return (this._node as XmlTreeNode).content ?? "";
  }

  set content(string: unknown) {
    this.nativeContent = this.encodeSpecialChars(String(string));
  }

  set nativeContent(content: string) {
    const libxml = Nokogiri.LibXml2!;
    let child = libxml.XmlTreeCommonStruct.children(this.pointerId);
    while (child) {
      const next = libxml.XmlTreeCommonStruct.next(child);
      libxml.xmlUnlinkNode(child);
      child = next;
    }

    libxml.xmlNodeSetContent(this.pointerId, content);
  }

  /** @missingRailsCall xmlEncodeSpecialChars — CONVERGEABLE nokogiri-libxml2-wasm-encode-special-chars */
  encodeSpecialChars(string: string): string {
    return string
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/\r/g, "&#13;");
  }

  text(): string {
    return this.content;
  }

  get children(): NodeSet {
    const libxml = Nokogiri.LibXml2!;
    const result: XmlNode[] = [];
    let child = libxml.XmlTreeCommonStruct.children(this.pointerId);
    while (child) {
      result.push(nokoXmlNodeWrap(null, child, this.document));
      child = libxml.XmlTreeCommonStruct.next(child);
    }
    return new NodeSet(this.document, result as Node[]);
  }

  get elementChildren(): NodeSet {
    return new NodeSet(
      this.document,
      this.children.toA().filter((child) => child.isElement()),
    );
  }

  setInnerHtml(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string): void {
    this.children = nodeOrTags;
  }

  set children(nodeOrTags: XmlNode | NodeSet | DocumentFragment | string) {
    const coerced = this.coerce(nodeOrTags);
    this.children.unlink();
    if (coerced instanceof NodeSet) {
      coerced.each((n) => this.addChildNodeAndReparentAttrs(n));
    } else {
      this.addChildNodeAndReparentAttrs(coerced);
    }
  }

  unlink(): this {
    const node = this.pointerId;
    Nokogiri.LibXml2!.xmlUnlinkNode(node);
    nokoXmlDocumentPinNode(node, this.document);
    return this;
  }

  set(name: unknown, value: unknown): void {
    if (this._node instanceof Nokogiri.LibXml2!.XmlElement)
      this._node.setAttr(String(name), String(value));
  }

  values(): string[] {
    return this.attributeNodes.map((a) => a.value);
  }

  isValue(value: string): boolean {
    return this.values().includes(value);
  }

  get attributeNodes(): AttrNode[] {
    if (!(this._node instanceof Nokogiri.LibXml2!.XmlElement)) return [];
    return this._node.attrs.map(
      (a: LibXmlAttribute) =>
        nokoXmlNodeWrap(
          null,
          (a as unknown as { _nodePtr: number })._nodePtr,
          this.document,
        ) as Attr,
    );
  }

  get attributes(): Record<string, this["attributeNodes"][number]> {
    return Object.fromEntries(this.attributeNodes.map((node) => [node.nodeName, node]));
  }

  keys(): string[] {
    return this.attributeNodes.map((node) => node.nodeName);
  }

  each(block: (pair: [string, string]) => void): object {
    const attributeNodes = this.attributeNodes;
    for (const node of attributeNodes) {
      block([node.nodeName, node.value]);
    }
    return attributeNodes;
  }

  isKey(attribute: string): boolean {
    return this.get(attribute) !== null;
  }

  removeAttribute(name: string): this["attributeNodes"][number] | undefined {
    const attr = this.isKey(name) ? this.attributes[name].remove() : undefined;
    return attr;
  }

  delete(name: string): this["attributeNodes"][number] | undefined {
    return this.removeAttribute(name);
  }

  attribute(name: string): this["attributeNodes"][number] | null {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
  }

  getAttribute(name: string): string | null {
    return this.get(name);
  }

  attr(name: string): string | null {
    return this.get(name);
  }

  setAttribute(name: unknown, value: unknown): void {
    this.set(name, value);
  }

  isMatches(selector: string): boolean {
    return this.ancestors().last()!.search(selector).isInclude(this);
  }

  fragment(tags: string): DocumentFragment {
    return new ((this.document as XmlDocument).relatedClass(
      "DocumentFragment",
    ) as typeof DocumentFragment)(this.document as XmlDocument, tags, this);
  }

  toString(): string {
    return (this.document as XmlNode).isXml() ? this.toXml() : this.toHtml();
  }

  traverse<T>(block: (node: XmlNode) => T): T {
    this.children.each((j) => j.traverse(block));
    return block(this);
  }

  accept(visitor: { visit(node: XmlNode): unknown }): unknown {
    return visitor.visit(this);
  }

  /** @missingRailsArgs join — PERMANENT */
  innerHtml(...args: unknown[]): string {
    return this.children.map((x) => x.toHtml(...(args as [{ saveWith?: number }?]))).join("");
  }

  /** @missingRailsArgs new — PERMANENT */
  serialize(...args: unknown[]): string {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (config: SaveOptions) => void) : undefined;
    const options = (
      args[0] !== null && typeof args[0] === "object"
        ? args.shift()
        : { encoding: args[0], saveWith: args[1] }
    ) as { encoding?: string | null; saveWith?: number };

    options.encoding ||= (this.document as { encoding?: string | null } | null)?.encoding;

    const io = new StringIO("");

    this.writeTo(io, options, block);
    return io.string();
  }

  toHtml(options: { saveWith?: number; encoding?: string | null } = {}): string {
    return this.toFormat(SaveOptions.DEFAULT_HTML, options);
  }

  toXml(options: { saveWith?: number; encoding?: string | null; indent?: number } = {}): string {
    options.saveWith ||= SaveOptions.DEFAULT_XML;
    return this.serialize(options);
  }

  writeXmlTo(
    io: StringIO,
    options: { saveWith?: number; encoding?: string | null; indent?: number } = {},
  ): void {
    options.saveWith ||= SaveOptions.DEFAULT_XML;
    this.writeTo(io, options);
  }

  canonicalize(
    mode: number | null = XML.XML_C14N_1_0,
    inclusiveNamespaces: string[] | null = null,
    withComments: boolean | null = false,
  ): string {
    const c14nRoot = this as XmlNode;
    return (this.document as XmlDocument).canonicalize(
      mode,
      inclusiveNamespaces,
      withComments,
      (node, parent) => {
        const tn = node instanceof XmlNode ? node : parent!;
        return tn.equals(c14nRoot) || tn.ancestors().isInclude(c14nRoot);
      },
    );
  }

  toXhtml(options: { saveWith?: number } = {}): string {
    return this.toFormat(SaveOptions.DEFAULT_XHTML, options);
  }

  writeTo(io: StringIO, ...options: unknown[]): void {
    const block =
      typeof options.at(-1) === "function"
        ? (options.pop() as (config: SaveOptions) => void)
        : undefined;
    const opts = (options[0] !== null && typeof options[0] === "object" ? options.shift() : {}) as {
      0?: string | null;
      1?: number;
      encoding?: string | null;
      saveWith?: number;
      indent?: number;
      indentText?: string;
    };
    const encoding =
      opts.encoding || opts[0] || (this.document as { encoding?: string | null } | null)?.encoding;
    const saveOptions = opts.saveWith || opts[1] || SaveOptions.FORMAT;
    const indentTimes = opts.indent ?? 2;
    const indentText = opts.indentText || " ";

    const indentation = indentTimes === 0 ? "" : indentText.repeat(indentTimes);

    const config = new SaveOptions(Number(saveOptions));
    if (block) block(config);

    this.nativeWriteTo(io, encoding ?? null, indentation, config.options);
  }

  /** @internal */
  protected nativeWriteTo(
    io: StringIO,
    encoding: string | null,
    indentString: string,
    options: number,
  ): StringIO {
    const libxml = Nokogiri.LibXml2!;
    const handler = new libxml.XmlStringOutputBufferHandler();
    const savectx = libxml.xmlSaveToIO(handler, encoding, options);
    libxml.xmlSaveSetIndentString(savectx, indentString);
    libxml.xmlSaveTree(savectx, this.pointerId);
    libxml.xmlSaveClose(savectx);
    io.write(handler.result);
    return io;
  }

  /** @internal */
  protected toFormat(
    saveOption: number,
    options: { saveWith?: number; encoding?: string | null },
  ): string {
    if (!options.saveWith) options.saveWith = saveOption;
    return this.serialize(options);
  }

  /** @internal */
  protected coerce(data: unknown): XmlNode | NodeSet {
    if (data instanceof NodeSet) {
      return data;
    } else if (data instanceof XML.DocumentFragment) {
      return data.children;
    } else if (typeof data === "string") {
      return this.fragment(data).children;
    } else if (!(data instanceof XML.Document) && data instanceof XmlNode) {
      return data;
    }

    throw new ArgumentError(
      `Requires a Node, NodeSet or String argument, and cannot accept a ${rbObjClassname(data)}.\n(You probably want to select a node from the Document with at() or search(), or create a new Node via Node.new().)\n`,
    );
  }

  /** @internal */
  protected addSibling(
    nextOrPrevious: "next" | "previous",
    nodeOrTags: XmlNode | NodeSet | DocumentFragment | string,
  ): XmlNode | NodeSet {
    if (!this.parent) throw new RuntimeError("Cannot add sibling to a node with no parent");

    const impl = nextOrPrevious === "next" ? "addNextSiblingNode" : "addPreviousSiblingNode";
    const iter = nextOrPrevious === "next" ? "reverseEach" : "each";

    const coerced = this.parent.coerce(nodeOrTags);
    if (coerced instanceof NodeSet) {
      let pivot: XmlNode | undefined;
      if (this.isText()) {
        pivot = (this.document as XmlDocument).createElement("dummy");
        this[impl](pivot);
      }
      const nodes = coerced.toA();
      for (const n of iter === "reverseEach" ? nodes.reverse() : nodes) (pivot ?? this)[impl](n);
      if (this.isText()) pivot!.unlink();
    } else {
      this[impl](coerced);
    }
    return coerced;
  }

  /** @internal */
  protected inspectAttributes(): string[] {
    return ["name", "namespace", "attributeNodes", "children"];
  }

  /** @internal */
  protected addNextSiblingNode(node: XmlNode): void {
    Nokogiri.LibXml2!.xmlUnlinkNode(node.pointerId);
    Nokogiri.LibXml2!.xmlAddNextSibling(this.pointerId, node.pointerId);
    relinkNamespace(node);
  }

  /** @internal */
  protected addPreviousSiblingNode(node: XmlNode): void {
    Nokogiri.LibXml2!.xmlUnlinkNode(node.pointerId);
    Nokogiri.LibXml2!.xmlAddPrevSibling(this.pointerId, node.pointerId);
    relinkNamespace(node);
  }

  /**
   * @internal
   * @missingRailsCall xmlReplaceNode — CONVERGEABLE nokogiri-libxml2-wasm-replace-node
   */
  protected replaceNode(node: XmlNode): void {
    this.addPreviousSiblingNode(node);
    this.unlink();
  }

  /** @internal */
  protected setNamespace(namespace: Namespace | null): void {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    const ns = namespace === null ? 0 : namespace._node.nsPtr!;

    libxml.xmlSetNs(node, ns);

    if (
      ns &&
      this.type === XmlNode.ELEMENT_NODE &&
      !libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(node), node, namespace!.prefix)
    ) {
      const definition = libxml.xmlNewNs(node, namespace!.href, namespace!.prefix ?? undefined);
      if (definition) libxml.xmlSetNs(node, definition);
    }
  }

  /** @internal */
  protected addChildNode(node: XmlNode): void {
    Nokogiri.LibXml2!.xmlUnlinkNode(node.pointerId);
    Nokogiri.LibXml2!.xmlAddChild(this.pointerId, node.pointerId);
    relinkNamespace(node);
  }

  /** @internal */
  protected addChildNodeAndReparentAttrs(node: XmlNode): void {
    this.addChildNode(node);
    if (!(node._node instanceof Nokogiri.LibXml2!.XmlElement)) return;
    for (const attrNode of node._node.attrs.filter((a) => a.name.includes(":"))) {
      const { name, value } = attrNode;
      attrNode.remove();
      node.set(name, value);
    }
  }
}

/**
 * @internal
 * @missingRailsCall xmlSplitQName2 — CONVERGEABLE nokogiri-relink-namespace-qname-and-nsdef-arms
 */
function relinkNamespace(reparented: XmlNode): void {
  const libxml = Nokogiri.LibXml2!;
  const cReparented = reparented.pointerId;

  if (reparented.type !== XmlNode.ELEMENT_NODE) return;

  const cNs = libxml.XmlNodeStruct.namespace(cReparented);
  if (!cNs || !libxml.XmlNsStruct.prefix(cNs)) {
    if (!reparented.name!.includes(":")) {
      const ns = libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(cReparented), cReparented, null);

      if (ns) libxml.xmlSetNs(cReparented, ns);
    }
  }

  if (!libxml.XmlTreeCommonStruct.parent(cReparented)) return;

  const cDoc = libxml.XmlTreeCommonStruct.doc(cReparented);
  const cParent = libxml.XmlTreeCommonStruct.parent(cReparented);
  if (
    !libxml.XmlNodeStruct.namespace(cReparented) &&
    cDoc !== cParent &&
    (reparented.document as XmlDocument | null)?.namespaceInheritance === true
  ) {
    libxml.xmlSetNs(cReparented, libxml.XmlNodeStruct.namespace(cParent));
  }
}

/** @internal */
export const unlinkedNodes = new WeakMap<object, Set<number>>();

/** @internal */
export function nokoXmlDocumentPinNode(node: number, rbDocument: unknown): void {
  let tuple = unlinkedNodes.get(rbDocument as object);
  if (tuple === undefined) unlinkedNodes.set(rbDocument as object, (tuple = new Set()));
  tuple.add(node);
}

/** @internal */
export const nodeCaches = new WeakMap<object, Map<number, XmlNode>>();

/** @internal */
export function nokoXmlNodeWrap(
  rbClass: { prototype: object } | null,
  cNode: number,
  rbDocument: unknown,
): XmlNode {
  const libxml = Nokogiri.LibXml2!;
  const type = libxml.XmlTreeCommonStruct.type(cNode);
  if (type === XmlNode.DOCUMENT_NODE || type === XmlNode.HTML_DOCUMENT_NODE) {
    return rbDocument as XmlNode;
  }

  const nodeHasADocument = rbDocument !== null;

  const rbNode = nodeHasADocument ? nodeCaches.get(rbDocument as object)?.get(cNode) : undefined;
  if (rbNode !== undefined) return rbNode;

  if (rbClass == null) {
    switch (type) {
      case XmlNode.ELEMENT_NODE:
        rbClass = XML.Element;
        break;
      case XmlNode.TEXT_NODE:
        rbClass = XML.Text;
        break;
      case XmlNode.ATTRIBUTE_NODE:
        rbClass = XML.Attr;
        break;
      case XmlNode.ENTITY_REF_NODE:
        rbClass = XML.EntityReference;
        break;
      case XmlNode.COMMENT_NODE:
        rbClass = XML.Comment;
        break;
      case XmlNode.DOCUMENT_FRAG_NODE:
        rbClass = XML.DocumentFragment;
        break;
      case XmlNode.PI_NODE:
        rbClass = XML.ProcessingInstruction;
        break;
      case XmlNode.ENTITY_DECL:
        rbClass = XML.EntityDecl;
        break;
      case XmlNode.CDATA_SECTION_NODE:
        rbClass = XML.CDATA;
        break;
      case XmlNode.DTD_NODE:
        rbClass = XML.DTD;
        break;
      case XmlNode.ATTRIBUTE_DECL:
        rbClass = XML.AttributeDecl;
        break;
      case XmlNode.ELEMENT_DECL:
        rbClass = XML.ElementDecl;
        break;
      default:
        rbClass = XmlNode;
    }
  }

  const rbNewNode: XmlNode = Object.create(rbClass.prototype) as XmlNode;
  Object.assign(rbNewNode, { _node: libxml.createNode(cNode), document: rbDocument });

  if (nodeHasADocument) {
    let rbNodeCache = nodeCaches.get(rbDocument as object);
    if (rbNodeCache === undefined) nodeCaches.set(rbDocument as object, (rbNodeCache = new Map()));
    rbNodeCache.set(cNode, rbNewNode);
    (rbDocument as XmlDocument).decorate(rbNewNode);
  }

  return rbNewNode;
}

/** @internal */
export function nokoXmlNamespaceWrap(cNamespace: number, cDocument: unknown): Namespace {
  const libxml = Nokogiri.LibXml2!;
  return new Namespace(
    {
      prefix: libxml.XmlNsStruct.prefix(cNamespace) || null,
      href: libxml.XmlNsStruct.href(cNamespace),
      nsPtr: cNamespace,
    },
    cDocument,
  );
}

include(XmlNode, Searchable);
include(XmlNode, ClassResolver);
XML.Node = XmlNode;

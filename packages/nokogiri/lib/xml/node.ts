import type {
  XmlAttribute as LibXmlAttribute,
  XmlNode as LibXmlNode,
  XmlTreeNode,
} from "libxml2-wasm";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { num2int, stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { include, type Included, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import {
  rbBuiltinClassName,
  rbModName,
  rbObjAsString,
  rbObjClass,
  rbObjClassname,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";

import { XML, Nokogiri } from "../namespaces.js";

import type { ElementDescription } from "../html4/element-description.js";
import type { Node as Html5Node } from "../html5/node.js";
import type { Attr } from "./attr.js";
import type { DTD } from "./dtd.js";
import type { Document } from "./document.js";
import type { DocumentFragment } from "./document-fragment.js";
import type { ParseOptions } from "./parse-options.js";
import { Namespace } from "./namespace.js";
import { nokoXmlNodeSetWrap, NodeSet } from "./node-set.js";
import { Node as PPNode } from "./pp/node.js";
import { SaveOptions } from "./node/save-options.js";
import * as Searchable from "./searchable.js";
import {
  nokoErrorArrayPusher,
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  SyntaxError,
} from "./syntax-error.js";
import { ClassResolver } from "../class-resolver.js";
import { nokoIoWrite, type Readable } from "../readable.js";
import { usesLibxml } from "../version/info.js";

const XML_ERR_OK = 0;
const XML_ERR_INTERNAL_ERROR = 1;
const XML_ERR_NO_MEMORY = 2;

export interface Node {
  css(...args: unknown[]): NodeSet;
  atCss(...args: unknown[]): Node | null;
  at(...args: unknown[]): Node | null;
  search(...args: unknown[]): NodeSet;
  xpath(...args: unknown[]): NodeSet;
  atXpath(...args: unknown[]): Node | null;
  greaterThan(selector: string): NodeSet;
  relatedClass(className: string): unknown;
  get nodeName(): string | null;
  set nodeName(newName: string);
}

export class Node {
  declare addNamespace: Node["addNamespaceDefinition"];
  declare hasAttribute: Node["isKey"];
  static readonly ELEMENT_NODE = 1;
  static readonly ATTRIBUTE_NODE = 2;
  static readonly TEXT_NODE = 3;
  static readonly CDATA_SECTION_NODE = 4;
  static readonly ENTITY_REF_NODE = 5;
  static readonly PI_NODE = 7;
  static readonly COMMENT_NODE = 8;
  static readonly DOCUMENT_NODE = 9;
  static readonly DOCUMENT_TYPE_NODE = 10;
  static readonly DOCUMENT_FRAG_NODE = 11;
  static readonly HTML_DOCUMENT_NODE = 13;
  static readonly DTD_NODE = 14;
  static readonly ELEMENT_DECL = 15;
  static readonly ATTRIBUTE_DECL = 16;
  static readonly ENTITY_DECL = 17;
  static readonly NAMESPACE_DECL = 18;
  static readonly XINCLUDE_START = 19;
  static readonly XINCLUDE_END = 20;
  static readonly IMPLIED_XPATH_CONTEXTS: readonly string[] = [".//"];
  static readonly SaveOptions = SaveOptions;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _node!: XmlTreeNode | LibXmlNode | LibXmlAttribute;
  document: unknown;

  declare inspect: Included<typeof PPNode>["inspect"];
  declare prettyPrint: Included<typeof PPNode>["prettyPrint"];

  constructor(
    name: string | Node["_node"],
    document: unknown = null,
    block?: (node: Node) => void,
  ) {
    if (name === null || typeof name !== "object") {
      const rbDocumentNode = document;
      if (!(rbDocumentNode instanceof Node)) {
        throw new ArgumentError("document must be a Nokogiri::XML::Node");
      }
      if (!(rbDocumentNode instanceof XML.Document)) {
        warn(
          "Passing a Node as the second parameter to Node.new is deprecated. Please pass a Document instead, or prefer an alternative constructor like Node#add_child. This will become an error in Nokogiri v1.17.0.",
          { category: ":deprecated" },
        );
      }
      const libxml = Nokogiri.LibXml2!;
      const cDocumentNode = rbDocumentNode.pointerId;

      const cNode = libxml.xmlNewDocNode(
        libxml.XmlTreeCommonStruct.doc(cDocumentNode),
        0,
        stringValueCStr(name),
      );
      nokoXmlDocumentPinNode(cNode);

      const rbNode = nokoXmlNodeWrap(
        new.target === Node ? null : new.target,
        cNode,
        rbDocumentNode.document,
      );

      if (block) block(rbNode);

      return rbNode;
    }
    this._node = name;
    this.document = document;
    if (document === null) return;
    (document as Document).nodeCache.set(this.pointerId, this);
  }

  get pointerId(): number {
    if (this._node === undefined) {
      throw new RuntimeError(
        `Uninitialized ${rbModName(rbObjClass(this))} struct (null data pointer)`,
      );
    }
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
    return this.pointerId === (other as Node).pointerId;
  }

  compareTo(other: unknown): number | null {
    if (!(other instanceof Node)) return null;
    if (!(this.document as Document).equals(other.document)) return null;

    return this.compare(other);
  }

  decorateBang(): void {
    (this.document as Document).decorate(this);
  }

  addChild(nodeOrTags: unknown): Node | NodeSet {
    nodeOrTags = this.coerce(nodeOrTags);
    if (nodeOrTags instanceof NodeSet) {
      nodeOrTags.each((n) => this.addChildNodeAndReparentAttrs(n));
    } else {
      this.addChildNodeAndReparentAttrs(nodeOrTags as Node);
    }
    return nodeOrTags as Node | NodeSet;
  }

  prependChild(nodeOrTags: Node | NodeSet | DocumentFragment | string): Node | NodeSet {
    const first = this.children.first();
    if (first) {
      if (
        this.isDocument() &&
        !(
          nodeOrTags instanceof Node &&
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
    let newParent: Node | null;
    if (typeof nodeOrTags === "string") {
      const contextNode = (this.parent ?? this.document) as Node;
      newParent = (contextNode.coerce(nodeOrTags) as NodeSet).first();
      if (newParent == null) {
        throw new RuntimeError(
          `Failed to parse '${nodeOrTags}' in the context of a '${contextNode.name}' element`,
        );
      }
    } else if (nodeOrTags instanceof Node) {
      newParent = nodeOrTags.dup();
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

  append(nodeOrTags: Node | NodeSet | DocumentFragment | string): Node | NodeSet {
    this.addChild(nodeOrTags);
    return this;
  }

  addPreviousSibling(nodeOrTags: Node | NodeSet | DocumentFragment | string): Node | NodeSet {
    if (
      this.parent?.isDocument() &&
      !(
        nodeOrTags instanceof Node &&
        (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
      )
    ) {
      throw new ArgumentError("A document may not have multiple root nodes.");
    }

    return this.addSibling("previous", nodeOrTags);
  }

  addNextSibling(nodeOrTags: Node | NodeSet | DocumentFragment | string): Node | NodeSet {
    if (
      this.parent?.isDocument() &&
      !(
        nodeOrTags instanceof Node &&
        (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
      )
    ) {
      throw new ArgumentError("A document may not have multiple root nodes.");
    }

    return this.addSibling("next", nodeOrTags);
  }

  before(nodeOrTags: Node | NodeSet | DocumentFragment | string): this {
    this.addPreviousSibling(nodeOrTags);
    return this;
  }

  after(nodeOrTags: Node | NodeSet | DocumentFragment | string): this {
    this.addNextSibling(nodeOrTags);
    return this;
  }

  replace(nodeOrTags: Node | NodeSet | DocumentFragment | string): Node | NodeSet {
    if (!this.parent) throw new RuntimeError("Cannot replace a node with no parent");

    if (this.isText()) {
      const replacee = (this.document as Document).createElement("dummy");
      this.addPreviousSiblingNode(replacee);
      this.unlink();
      return replacee.replace(nodeOrTags);
    }

    nodeOrTags = this.parent.coerce(nodeOrTags);

    if (nodeOrTags instanceof NodeSet) {
      nodeOrTags.each((n) => this.addPreviousSibling(n));
      this.unlink();
    } else {
      this.replaceNode(nodeOrTags);
    }
    return nodeOrTags;
  }

  swap(nodeOrTags: Node | NodeSet | DocumentFragment | string): this {
    this.replace(nodeOrTags);
    return this;
  }

  get nextSibling(): Node | null {
    const sibling = Nokogiri.LibXml2!.XmlTreeCommonStruct.next(this.pointerId);
    if (!sibling) return null;

    return nokoXmlNodeWrap(null, sibling, this.document);
  }

  get previousSibling(): Node | null {
    const sibling = Nokogiri.LibXml2!.XmlTreeCommonStruct.prev(this.pointerId);
    if (!sibling) return null;

    return nokoXmlNodeWrap(null, sibling, this.document);
  }

  get child(): Node | null {
    const child = Nokogiri.LibXml2!.XmlTreeCommonStruct.children(this.pointerId);
    if (!child) return null;

    return nokoXmlNodeWrap(null, child, this.document);
  }

  get next(): Node | null {
    return this.nextSibling;
  }

  set next(nodeOrTags: Node | NodeSet | DocumentFragment | string) {
    this.addNextSibling(nodeOrTags);
  }

  remove(): this {
    return this.unlink();
  }

  innerText(): string | null {
    return Nokogiri.LibXml2!.xmlNodeGetContent(this.pointerId);
  }

  get elements(): NodeSet {
    return this.elementChildren;
  }

  get parent(): Node | null {
    const cParent = Nokogiri.LibXml2!.XmlTreeCommonStruct.parent(this.pointerId);
    if (!cParent) return null;
    return nokoXmlNodeWrap(null, cParent, this.document);
  }

  set parent(parentNode: Node | DocumentFragment) {
    parentNode.addChild(this);
  }

  set defaultNamespace(url: string) {
    this.addNamespaceDefinition(null, url);
  }

  get namespace(): Namespace | null {
    const libxml = Nokogiri.LibXml2!;
    if (this.type !== Node.ELEMENT_NODE && this.type !== Node.ATTRIBUTE_NODE) return null;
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

  /** @internal */
  private static readonly XINCLUDE_NAMESPACES = Object.freeze({
    xi2001: "http://www.w3.org/2001/XInclude",
    xi2003: "http://www.w3.org/2003/XInclude",
  });

  /** @internal */
  private static readonly XINCLUDE_QUERY =
    "descendant-or-self::xi2001:include[not(ancestor::xi2001:include) and not(ancestor::xi2003:include)] | " +
    "descendant-or-self::xi2003:include[not(ancestor::xi2001:include) and not(ancestor::xi2003:include)]";

  doXinclude(
    options: ParseOptions | number = XML.ParseOptions.DEFAULT_XML,
    { safeCopy = true }: { safeCopy?: boolean } = {},
    block?: (options: ParseOptions) => void,
  ): this {
    if (typeof options === "number") options = new XML.ParseOptions(options);
    if (block !== undefined) block(options);

    if (safeCopy && usesLibxml()) {
      this.xpath(Node.XINCLUDE_QUERY, Node.XINCLUDE_NAMESPACES).each((includeNode) => {
        includeNode.safeProcessXinclude(options.toI());
      });
    } else {
      this.processXincludes(options.toI());
    }

    return this;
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
    if (this.type !== Node.ELEMENT_NODE) return definitions;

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
      if (this.type !== Node.ELEMENT_NODE) {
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
    if (!rbObjRespondTo(this, "parent")) return new NodeSet(this.document);
    if (!this.parent) return new NodeSet(this.document);

    const parents: Node[] = [this.parent];

    while (rbObjRespondTo(parents.at(-1), "parent")) {
      const ctxParent = parents.at(-1)!.parent;
      if (!ctxParent) break;

      parents.push(ctxParent);
    }

    if (selector == null) return new NodeSet(this.document, parents as Html5Node[]);

    const root = parents.at(-1)!;
    const searchResults = root.search(selector);

    return new NodeSet(
      this.document,
      parents.filter((parent) => searchResults.isInclude(parent)) as Html5Node[],
    );
  }

  /** @missingRailsCall get — PERMANENT */
  get(name: string | null): string | null {
    if (name == null) return null;

    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    const attribute = stringValueCStr(String(name));
    let value: string | null;

    const colon = attribute.indexOf(":");
    if (colon !== -1) {
      const prefix = attribute.slice(0, colon);
      const attrName = attribute.slice(colon + 1);

      const ns = libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(node), node, prefix);
      if (ns) {
        value = libxml.xmlGetNsProp(node, attrName, libxml.XmlNsStruct.href(ns));
      } else {
        value = libxml.xmlGetProp(node, attribute);
      }
    } else {
      value = libxml.xmlGetNoNsProp(node, attribute);
    }

    return value;
  }

  attributeWithNs(name: string, namespace: string | null): Attr | null {
    const prop = Nokogiri.LibXml2!.xmlHasNsProp(this.pointerId, name, namespace);

    if (!prop) return null;
    return nokoXmlNodeWrap(null, prop, this.document) as Attr;
  }

  get externalSubset(): DTD | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlTreeCommonStruct.doc(node)) return null;

    const doc = libxml.XmlTreeCommonStruct.doc(node);
    const dtd = libxml.XmlDocStruct.extSubset(doc);

    if (!dtd) return null;

    return nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD;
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

  createInternalSubset(
    name: string | null,
    externalId: string | null,
    systemId: string | null,
  ): DTD | null {
    const libxml = Nokogiri.LibXml2!;

    const doc = libxml.XmlTreeCommonStruct.doc(this.pointerId);

    if (libxml.xmlGetIntSubset(doc)) {
      throw new RuntimeError("Document already has an internal subset");
    }

    const dtd = libxml.xmlCreateIntSubset(
      doc,
      name == null ? null : stringValueCStr(name),
      externalId == null ? null : stringValueCStr(externalId),
      systemId == null ? null : stringValueCStr(systemId),
    );

    if (!dtd) return null;

    return nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD;
  }

  createExternalSubset(
    name: string | null,
    externalId: string | null,
    systemId: string | null,
  ): DTD | null {
    const libxml = Nokogiri.LibXml2!;

    const doc = libxml.XmlTreeCommonStruct.doc(this.pointerId);

    if (libxml.XmlDocStruct.extSubset(doc)) {
      throw new RuntimeError("Document already has an external subset");
    }

    const dtd = libxml.xmlNewDtd(
      doc,
      name == null ? null : stringValueCStr(name),
      externalId == null ? null : stringValueCStr(externalId),
      systemId == null ? null : stringValueCStr(systemId),
    );

    if (!dtd) return null;

    return nokoXmlNodeWrap(null, dtd, this.document) as unknown as DTD;
  }

  get path(): string {
    return Nokogiri.LibXml2!.xmlGetNodePath(this.pointerId) ?? "?";
  }

  isComment(): boolean {
    return this.type === Node.COMMENT_NODE;
  }

  isProcessingInstruction(): boolean {
    return this.type === Node.PI_NODE;
  }

  isXml(): boolean {
    return this.type === Node.DOCUMENT_NODE;
  }

  isHtml(): boolean {
    return this.type === Node.HTML_DOCUMENT_NODE;
  }

  isDocument(): boolean {
    return this.type === Node.DOCUMENT_NODE || this.type === Node.HTML_DOCUMENT_NODE;
  }

  isFragment(): boolean {
    return this.type === Node.DOCUMENT_FRAG_NODE;
  }

  get description(): ElementDescription | null {
    if ((this.document as Node).isXml()) return null;

    return Nokogiri.HTML4.ElementDescription.get(this.name!);
  }

  get name(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    if (libxml.XmlTreeCommonStruct.cName(node)) {
      return libxml.UTF8ToString(libxml.XmlTreeCommonStruct.cName(node));
    }
    return null;
  }

  set name(newName: string) {
    newName = stringValueCStr(newName);
    Nokogiri.LibXml2!.xmlNodeSetName(this.pointerId, newName);
  }

  isElement(): boolean {
    return this.type === Node.ELEMENT_NODE;
  }

  isText(): boolean {
    return this.type === Node.TEXT_NODE;
  }

  isCdata(): boolean {
    return this.type === Node.CDATA_SECTION_NODE;
  }

  isBlank(): boolean {
    return Nokogiri.LibXml2!.xmlIsBlankNode(this.pointerId) === 1;
  }

  get content(): string | null {
    return Nokogiri.LibXml2!.xmlNodeGetContent(this.pointerId);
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

  encodeSpecialChars(string: string): string {
    const libxml = Nokogiri.LibXml2!;
    return libxml.xmlEncodeSpecialChars(
      libxml.XmlTreeCommonStruct.doc(this.pointerId),
      stringValueCStr(string),
    );
  }

  text(): string | null {
    return Nokogiri.LibXml2!.xmlNodeGetContent(this.pointerId);
  }

  get children(): NodeSet {
    const libxml = Nokogiri.LibXml2!;
    const result: Node[] = [];
    let child = libxml.XmlTreeCommonStruct.children(this.pointerId);
    while (child) {
      result.push(nokoXmlNodeWrap(null, child, this.document));
      child = libxml.XmlTreeCommonStruct.next(child);
    }
    return nokoXmlNodeSetWrap(result as Html5Node[], this.document);
  }

  dup(level = 1, newParentDoc: unknown = this.document): this {
    const copy = (this.document as Document)._undecorate(rbObjDup(this));
    return copy.initializeCopyWithArgs(this, level, newParentDoc as Document);
  }

  clone(level = 1, newParentDoc: unknown = this.document): this {
    return rbObjClone(this).initializeCopyWithArgs(this, level, newParentDoc as Document);
  }

  /** @internal */
  protected initializeCopyWithArgs(rbOther: Node, rbLevel: number, rbNewParentDoc: Document): this {
    if (!(rbOther instanceof Node)) {
      throw new TypeError("argument must be a kind of Nokogiri::XML::Node");
    }

    nokoXmlDocumentUnwrap(rbNewParentDoc);

    const cSelf = Nokogiri.LibXml2!.xmlDocCopyNode(
      rbOther.pointerId,
      rbNewParentDoc.pointerId,
      rbLevel,
    );
    if (!cSelf) return null!;

    (this as { _node: Node["_node"] })._node = Nokogiri.LibXml2!.createNode(cSelf);
    this.document = rbNewParentDoc;
    nokoXmlDocumentPinNode(cSelf);

    rbNewParentDoc.nodeCache.set(this.pointerId, this);
    rbNewParentDoc.decorate(this);

    return this;
  }

  get elementChildren(): NodeSet {
    return nokoXmlNodeSetWrap(
      this.children.toA().filter((child) => child.isElement()),
      this.document,
    );
  }

  setInnerHtml<T extends Node | NodeSet | DocumentFragment | string>(nodeOrTags: T): T {
    this.children = nodeOrTags;
    return nodeOrTags;
  }

  set children(nodeOrTags: Node | NodeSet | DocumentFragment | string) {
    nodeOrTags = this.coerce(nodeOrTags);
    this.children.unlink();
    if (nodeOrTags instanceof NodeSet) {
      nodeOrTags.each((n) => this.addChildNodeAndReparentAttrs(n));
    } else {
      this.addChildNodeAndReparentAttrs(nodeOrTags);
    }
  }

  get line(): number {
    return Nokogiri.LibXml2!.xmlGetLineNo(this.pointerId);
  }

  set line(rbLineNumber: number) {
    const { XmlNodeStruct } = Nokogiri.LibXml2!;
    const lineNumber = num2int(rbLineNumber);
    const cNode = this.pointerId;

    if (lineNumber < 65535) {
      XmlNodeStruct.setLine(cNode, lineNumber);
    } else {
      XmlNodeStruct.setLine(cNode, 65535);
      if (this.type === Node.TEXT_NODE) {
        XmlNodeStruct.setPsvi(cNode, lineNumber);
      }
    }
  }

  unlink(): this {
    const node = this.pointerId;
    Nokogiri.LibXml2!.xmlUnlinkNode(node);
    nokoXmlDocumentPinNode(node);
    return this;
  }

  set(name: unknown, value: unknown): void {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    let ns = 0;

    if (this.type !== Node.ELEMENT_NODE) return;
    const property = stringValueCStr(rbObjAsString(name));
    const cValue = stringValueCStr(rbObjAsString(value));

    const [splitName, prefixLen] = libxml.xmlSplitQName3(property);
    let localName = splitName;
    if (localName !== null) {
      const prefix = property.slice(0, prefixLen);
      ns = libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(node), node, prefix);
    }
    if (!ns) {
      localName = property;
    }

    unlinkWrappedAttrChildren(
      this,
      libxml.xmlHasNsProp(node, localName!, ns ? libxml.XmlNsStruct.href(ns) : null),
    );

    libxml.xmlSetNsProp(node, ns, localName!, cValue);
  }

  values(): string[] {
    return this.attributeNodes.map((a) => a.value);
  }

  isValue(value: string): boolean {
    return this.values().includes(value);
  }

  get attributeNodes(): Attr[] {
    const cNode = this.pointerId;

    return nokoXmlNodeAttrs(cNode, this.document);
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
    return new (
      (this.document as Document).relatedClass("DocumentFragment") as typeof DocumentFragment
    )(this.document as Document, tags, this);
  }

  parse(
    stringOrIo: string | Uint8Array | Readable,
    options: ParseOptions | number | null = null,
    block?: (options: ParseOptions) => void,
  ): NodeSet {
    const document = this.document as Document;
    if (!this.isElement() && !this.isDocument() && (!this.parent || this.parent.isFragment())) {
      return document.parse(stringOrIo, options);
    }

    options ??= document.isHtml() ? XML.ParseOptions.DEFAULT_HTML : XML.ParseOptions.DEFAULT_XML;
    if (typeof options === "number") options = new XML.ParseOptions(options);
    if (block !== undefined) block(options);

    const contents = (
      rbObjRespondTo(stringOrIo, "read") ? (stringOrIo as Readable).read() : stringOrIo
    ) as string | Uint8Array;

    if (contents.length === 0) return new NodeSet(document);

    const errorCount = document.errors.length;
    let nodeSet = this.inContext(contents, options.toI());

    if (document.errors.length > errorCount) {
      if (!options.isRecover()) throw document.errors[errorCount];

      if (nodeSet.isEmpty()) {
        const fragment = (
          document.relatedClass("DocumentFragment") as typeof DocumentFragment
        ).parse(contents);
        nodeSet = fragment.children;
      }
    }

    return nodeSet;
  }

  toString(): string {
    return (this.document as Node).isXml() ? this.toXml() : this.toHtml();
  }

  traverse<T>(block: (node: Node) => T): T {
    this.children.each((j) => j.traverse(block));
    return block(this);
  }

  accept(visitor: { visit(node: Node): unknown }): unknown {
    return visitor.visit(this);
  }

  /** @missingRailsArgs join — PERMANENT */
  innerHtml(...args: unknown[]): string {
    return this.children.map((x) => x.toHtml(...(args as [{ saveWith?: number }?]))).join("");
  }

  serialize(...args: unknown[]): string {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (config: SaveOptions) => void) : undefined;
    const options = (
      args[0] !== null && typeof args[0] === "object"
        ? args.shift()
        : { encoding: args[0], saveWith: args[1] }
    ) as { encoding?: string | null; saveWith?: number };

    options.encoding ||= (this.document as { encoding?: string | null } | null)?.encoding;

    const encoding = Encoding.find(options.encoding || "UTF-8")!;

    const io = new StringIO<Uint8Array>(new Uint8Array(0));

    this.writeTo(io, options, block);
    return encode(forceEncoding(io.string(), encoding), Encoding.UTF_8) as string;
  }

  toHtml(
    options: { preserveNewline?: boolean; saveWith?: number; encoding?: string | null } = {},
  ): string {
    return this.toFormat(SaveOptions.DEFAULT_HTML, options);
  }

  toXml(options: { saveWith?: number; encoding?: string | null; indent?: number } = {}): string {
    options.saveWith ??= SaveOptions.DEFAULT_XML;
    return this.serialize(options);
  }

  writeHtmlTo(
    io: StringIO<string | Uint8Array>,
    options: { saveWith?: number; encoding?: string | null; indent?: number } = {},
  ): StringIO<string | Uint8Array> {
    return this.writeFormatTo(SaveOptions.DEFAULT_HTML, io, options);
  }

  writeXhtmlTo(
    io: StringIO<string | Uint8Array>,
    options: { saveWith?: number; encoding?: string | null; indent?: number } = {},
  ): StringIO<string | Uint8Array> {
    return this.writeFormatTo(SaveOptions.DEFAULT_XHTML, io, options);
  }

  writeXmlTo(
    io: StringIO<string | Uint8Array>,
    options: { saveWith?: number; encoding?: string | null; indent?: number } = {},
  ): StringIO<string | Uint8Array> {
    options.saveWith ??= SaveOptions.DEFAULT_XML;
    return this.writeTo(io, options);
  }

  canonicalize(
    mode: number | null = XML.XML_C14N_1_0,
    inclusiveNamespaces: string[] | null = null,
    withComments: boolean | null = false,
  ): string {
    const c14nRoot = this as Node;
    return (this.document as Document).canonicalize(
      mode,
      inclusiveNamespaces,
      withComments,
      (node, parent) => {
        const tn = node instanceof Node ? node : parent!;
        return tn.equals(c14nRoot) || tn.ancestors().isInclude(c14nRoot);
      },
    );
  }

  toXhtml(options: { saveWith?: number; encoding?: string | null; indent?: number } = {}): string {
    return this.toFormat(SaveOptions.DEFAULT_XHTML, options);
  }

  writeTo(io: StringIO<string | Uint8Array>, ...options: unknown[]): StringIO<string | Uint8Array> {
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
    const saveOptions = opts.saveWith ?? opts[1] ?? SaveOptions.FORMAT;
    const indentTimes = opts.indent ?? 2;
    const indentText = opts.indentText || " ";

    const indentation = indentTimes === 0 ? "" : indentText.repeat(indentTimes);

    const config = new SaveOptions(Number(saveOptions));
    if (block) block(config);

    return this.nativeWriteTo(io, encoding ?? null, indentation, config.options);
  }

  /** @internal */
  nativeWriteTo(
    io: StringIO<string | Uint8Array>,
    encoding: string | null,
    indentString: string,
    options: number,
  ): StringIO<string | Uint8Array> {
    const libxml = Nokogiri.LibXml2!;
    const write = (cBuffer: Uint8Array): number => nokoIoWrite(io, cBuffer);
    const savectx = libxml.xmlSaveToIO({ write, close: () => true }, encoding, options);
    libxml.xmlSaveSetIndentString(savectx, indentString);
    libxml.xmlSaveTree(savectx, this.pointerId);
    libxml.xmlSaveClose(savectx);
    return io;
  }

  /** @internal */
  protected toFormat(
    saveOption: number,
    options: { saveWith?: number; encoding?: string | null },
  ): string {
    if (options.saveWith == null) options.saveWith = saveOption;
    return this.serialize(options);
  }

  /** @internal */
  protected writeFormatTo(
    saveOption: number,
    io: StringIO<string | Uint8Array>,
    options: { saveWith?: number; encoding?: string | null; indent?: number },
  ): StringIO<string | Uint8Array> {
    options.saveWith ??= saveOption;
    return this.writeTo(io, options);
  }

  /** @internal */
  htmlStandardSerialize(
    preserveNewline: boolean,
    parseNoscriptContentAsText: boolean | null,
  ): string {
    const output: string[] = [];
    outputNode(output, this.pointerId, preserveNewline, parseNoscriptContentAsText === true);
    return output.join("");
  }

  /** @internal */
  isPrependNewline(): boolean {
    return shouldPrependNewline(this.pointerId);
  }

  /** @internal */
  protected coerce(data: unknown): Node | NodeSet {
    if (data instanceof NodeSet) {
      return data;
    } else if (data instanceof XML.DocumentFragment) {
      return data.children;
    } else if (typeof data === "string") {
      return this.fragment(data).children;
    } else if (
      !(data instanceof XML.Document || data instanceof XML.Attr) &&
      data instanceof Node
    ) {
      return data;
    }

    throw new ArgumentError(
      `Requires a Node, NodeSet or String argument, and cannot accept a ${rbObjClassname(data)}.\n(You probably want to select a node from the Document with at() or search(), or create a new Node via Node.new().)\n`,
    );
  }

  /** @internal */
  protected addSibling(
    nextOrPrevious: "next" | "previous",
    nodeOrTags: Node | NodeSet | DocumentFragment | string,
  ): Node | NodeSet {
    if (!this.parent) throw new RuntimeError("Cannot add sibling to a node with no parent");

    const impl = nextOrPrevious === "next" ? "addNextSiblingNode" : "addPreviousSiblingNode";
    const iter = nextOrPrevious === "next" ? "reverseEach" : "each";

    const coerced = this.parent.coerce(nodeOrTags);
    if (coerced instanceof NodeSet) {
      let pivot: Node | undefined;
      if (this.isText()) {
        pivot = (this.document as Document).createElement("dummy");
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
  protected addNextSiblingNode(node: Node): void {
    reparentNodeWith(this, node, Nokogiri.LibXml2!.xmlAddNextSibling);
  }

  /** @internal */
  protected addPreviousSiblingNode(node: Node): void {
    reparentNodeWith(this, node, Nokogiri.LibXml2!.xmlAddPrevSibling);
  }

  /** @internal */
  protected replaceNode(node: Node): void {
    reparentNodeWith(this, node, xmlReplaceNodeWrapper);
    nokoXmlDocumentPinNode(this.pointerId);
  }

  /** @internal */
  private compare(other: Node): number {
    return Nokogiri.LibXml2!.xmlXPathCmpNodes(other.pointerId, this.pointerId);
  }

  /** @internal */
  private inContext(str: string | Uint8Array, options: number): NodeSet {
    const libxml = Nokogiri.LibXml2!;
    const { XmlTreeCommonStruct } = libxml;
    const node = this.pointerId;
    const cDoc = XmlTreeCommonStruct.doc(node);

    const doc = this.document as Document;
    const err = doc.errors;
    const docIsEmpty = !XmlTreeCommonStruct.children(cDoc);
    const nodeChildren = XmlTreeCommonStruct.children(node);
    const docChildren = XmlTreeCommonStruct.children(cDoc);

    const handlerState = { userData: 0, handler: 0 };
    nokoStructuredErrorFuncSaveAndSet(handlerState, err, nokoErrorArrayPusher);

    const [error, lst] = libxml.xmlParseInNodeContext(node, str, options);

    if (error !== XML_ERR_OK) {
      XmlTreeCommonStruct.setChildren(cDoc, docChildren);
      XmlTreeCommonStruct.setChildren(node, nodeChildren);
    }

    let childIter = XmlTreeCommonStruct.children(cDoc);
    while (childIter) {
      XmlTreeCommonStruct.setParent(childIter, cDoc);
      childIter = XmlTreeCommonStruct.next(childIter);
    }

    nokoStructuredErrorFuncRestore(handlerState);

    if (error !== XML_ERR_OK && docIsEmpty && XmlTreeCommonStruct.children(cDoc)) {
      childIter = node;
      while (XmlTreeCommonStruct.parent(childIter)) {
        childIter = XmlTreeCommonStruct.parent(childIter);
      }

      if (XmlTreeCommonStruct.type(childIter) === Node.DOCUMENT_FRAG_NODE) {
        XmlTreeCommonStruct.setChildren(cDoc, 0);
      }
    }

    switch (error) {
      case XML_ERR_INTERNAL_ERROR:
      case XML_ERR_NO_MEMORY:
        throw new RuntimeError(`error parsing fragment (${error})`);
      default:
        break;
    }

    const set: Node[] = [];

    let list = lst;
    while (list) {
      const tmp = XmlTreeCommonStruct.next(list);
      XmlTreeCommonStruct.setNext(list, 0);
      set.push(nokoXmlNodeWrap(null, list, doc));
      nokoXmlDocumentPinNode(list);
      list = tmp;
    }

    return nokoXmlNodeSetWrap(set as Html5Node[], doc);
  }

  /** @internal */
  protected processXincludes(flags: number): this {
    const cNode = this.pointerId;

    if (
      !Nokogiri.LibXml2!.XmlTreeCommonStruct.parent(cNode) &&
      nokoXmlNodeXincludeElementP(cNode)
    ) {
      throw new RuntimeError("cannot process XInclude on an unlinked <xi:include> node");
    }

    nokoXmlNodeProcessXincludeSubtree(cNode, flags);

    return this;
  }

  /** @internal */
  protected safeProcessXinclude(flags: number): null {
    const libxml = Nokogiri.LibXml2!;
    const cNode = this.pointerId;

    if (!libxml.XmlTreeCommonStruct.parent(cNode)) {
      throw new RuntimeError("cannot process XInclude on an unlinked <xi:include> node");
    }

    const cCopy = libxml.xmlDocCopyNode(cNode, libxml.XmlTreeCommonStruct.doc(cNode), 1);
    if (!cCopy) {
      throw new RuntimeError("Could not copy node for xinclude substitution");
    }

    libxml.xmlReplaceNode(cNode, cCopy);
    nokoXmlDocumentPinNode(cNode);

    nokoXmlNodeProcessXincludeSubtree(cCopy, flags);

    return null;
  }

  /** @internal */
  protected setNamespace(namespace: Namespace | null): void {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;
    const ns = namespace === null ? 0 : namespace._node.nsPtr!;

    libxml.xmlSetNs(node, ns);

    if (
      ns &&
      this.type === Node.ELEMENT_NODE &&
      !libxml.xmlSearchNs(libxml.XmlTreeCommonStruct.doc(node), node, namespace!.prefix)
    ) {
      const definition = libxml.xmlNewNs(node, namespace!.href, namespace!.prefix ?? undefined);
      if (definition) libxml.xmlSetNs(node, definition);
    }
  }

  /** @internal */
  addChildNode(node: Node): void {
    reparentNodeWith(this, node, Nokogiri.LibXml2!.xmlAddChild);
  }

  /** @internal */
  addChildNodeAndReparentAttrs(node: Node): void {
    this.addChildNode(node);
    if (!(node._node instanceof Nokogiri.LibXml2!.XmlElement)) return;
    for (const attrNode of node._node.attrs.filter((a) => a.name.includes(":"))) {
      const { name, value } = attrNode;
      attrNode.remove();
      node.set(name, value);
    }
  }
}

/** @internal */
function unlinkWrappedAttrChildren(self: Node, attr: number): void {
  const libxml = Nokogiri.LibXml2!;
  if (!attr || libxml.XmlTreeCommonStruct.type(attr) !== Node.ATTRIBUTE_NODE) return;

  let cur = libxml.XmlTreeCommonStruct.children(attr);
  while (cur) {
    const next = libxml.XmlTreeCommonStruct.next(cur);
    if ((self.document as Document).nodeCache.has(cur)) {
      nokoXmlDocumentPinNode(cur);
      libxml.xmlUnlinkNode(cur);
    }
    cur = next;
  }
}

/** @internal */
function outputTagname(out: string[], elem: number): void {
  const { XmlNodeStruct, XmlNsStruct } = Nokogiri.LibXml2!;
  let name = XmlNodeStruct.name_(elem);
  const ns = XmlNodeStruct.namespace(elem);
  if (
    ns &&
    XmlNsStruct.href_(ns) &&
    XmlNsStruct.prefix_(ns) &&
    XmlNsStruct.href(ns) !== "http://www.w3.org/1999/xhtml" &&
    XmlNsStruct.href(ns) !== "http://www.w3.org/1998/Math/MathML" &&
    XmlNsStruct.href(ns) !== "http://www.w3.org/2000/svg"
  ) {
    out.push(XmlNsStruct.prefix(ns), ":");
    name = name.slice(name.indexOf(":") + 1);
  }
  out.push(name);
}

/** @internal */
function outputAttrName(out: string[], attr: number): void {
  const { XmlNodeStruct, XmlNsStruct } = Nokogiri.LibXml2!;
  const ns = XmlNodeStruct.namespace(attr);
  let name = XmlNodeStruct.name_(attr);
  if (ns && XmlNsStruct.href_(ns)) {
    const uri = XmlNsStruct.href(ns);
    const localname = name.slice(name.indexOf(":") + 1);

    if (uri === "http://www.w3.org/XML/1998/namespace") {
      out.push("xml:");
      name = localname;
    } else if (uri === "http://www.w3.org/2000/xmlns/") {
      if (localname !== "xmlns") out.push("xmlns:");
      name = localname;
    } else if (uri === "http://www.w3.org/1999/xlink") {
      out.push("xlink:");
      name = localname;
    } else if (XmlNsStruct.prefix_(ns)) {
      out.push(XmlNsStruct.prefix(ns), ":");
      name = localname;
    }
  }
  out.push(name);
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "\u00A0": "&nbsp;",
  '"': "&quot;",
  "<": "&lt;",
  ">": "&gt;",
};

/** @perf 1.5x — PERMANENT */
const ATTR_ESCAPES_RE = /[&\u00A0"<>]/;
/** @perf 1.5x — PERMANENT */
const TEXT_ESCAPES_RE = /[&\u00A0<>]/;

/** @internal */
function outputEscapedString(out: string[], start: string, attr: boolean): void {
  if (!(attr ? ATTR_ESCAPES_RE : TEXT_ESCAPES_RE).test(start)) {
    out.push(start);
    return;
  }
  out.push(start.replace(attr ? /[&\u00A0"<>]/g : /[&\u00A0<>]/g, (ch) => HTML_ESCAPES[ch]));
}

/** @internal */
function shouldPrependNewline(node: number): boolean {
  const { XmlTreeCommonStruct, xmlNodeGetContent } = Nokogiri.LibXml2!;
  const name = XmlTreeCommonStruct.name_(node);
  const child = XmlTreeCommonStruct.children(node);

  if (!child || (name !== "pre" && name !== "textarea" && name !== "listing")) return false;

  return (
    XmlTreeCommonStruct.type(child) === Node.TEXT_NODE && xmlNodeGetContent(child)?.[0] === "\n"
  );
}

/** @internal */
function isOneOf(node: number, tagnames: string[]): boolean {
  const { XmlNodeStruct } = Nokogiri.LibXml2!;
  if (XmlNodeStruct.namespace(node)) return false;

  return tagnames.includes(XmlNodeStruct.name_(node));
}

const VOID_ELEMENTS =
  "area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr".split(
    " ",
  );

const UNESCAPED_TEXT_ELEMENTS = "style script xmp iframe noembed noframes plaintext".split(" ");

const NOSCRIPT_ELEMENT = ["noscript"];

/** @internal */
function outputNode(
  out: string[],
  root: number,
  preserveNewline: boolean,
  scriptingEnabled: boolean,
): void {
  const { XmlNodeStruct, xmlNodeGetContent } = Nokogiri.LibXml2!;
  const stack: (number | string)[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (typeof node === "string") {
      out.push(node);
      continue;
    }
    if (node !== root && XmlNodeStruct.next(node)) stack.push(XmlNodeStruct.next(node));

    const type = XmlNodeStruct.type(node);
    switch (type) {
      case Node.ELEMENT_NODE:
        out.push("<");
        outputTagname(out, node);

        for (let attr = XmlNodeStruct.properties(node); attr; attr = XmlNodeStruct.next(attr)) {
          out.push(" ");
          outputNode(out, attr, preserveNewline, scriptingEnabled);
        }
        out.push(">");

        if (!isOneOf(node, VOID_ELEMENTS)) {
          if (preserveNewline && shouldPrependNewline(node)) out.push("\n");
          const endTag = ["</"];
          outputTagname(endTag, node);
          endTag.push(">");
          stack.push(endTag.join(""));
          if (XmlNodeStruct.children(node)) stack.push(XmlNodeStruct.children(node));
        }
        break;

      case Node.ATTRIBUTE_NODE:
        outputAttrName(out, node);
        out.push('="');
        outputEscapedString(out, xmlNodeGetContent(node)!, true);
        out.push('"');
        break;

      case Node.TEXT_NODE: {
        const parent = XmlNodeStruct.parent(node);
        if (
          parent &&
          (isOneOf(parent, UNESCAPED_TEXT_ELEMENTS) ||
            (scriptingEnabled && isOneOf(parent, NOSCRIPT_ELEMENT)))
        ) {
          out.push(xmlNodeGetContent(node)!);
        } else {
          outputEscapedString(out, xmlNodeGetContent(node)!, false);
        }
        break;
      }

      case Node.CDATA_SECTION_NODE:
        out.push("<![CDATA[", xmlNodeGetContent(node)!, "]]>");
        break;

      case Node.COMMENT_NODE:
        out.push("<!--", xmlNodeGetContent(node)!, "-->");
        break;

      case Node.PI_NODE:
        out.push("<?", xmlNodeGetContent(node)!, ">");
        break;

      case Node.DOCUMENT_TYPE_NODE:
      case Node.DTD_NODE:
        out.push("<!DOCTYPE ", XmlNodeStruct.name_(node), ">");
        break;

      case Node.DOCUMENT_NODE:
      case Node.DOCUMENT_FRAG_NODE:
      case Node.HTML_DOCUMENT_NODE:
        if (XmlNodeStruct.children(node)) stack.push(XmlNodeStruct.children(node));
        break;

      default:
        throw new RuntimeError(`Unsupported document node (${type}); this is a bug in Nokogiri`);
    }
  }
}

/** @internal */
function relinkNamespace(reparented: number, rbDocument: unknown): void {
  const libxml = Nokogiri.LibXml2!;
  const { XmlNodeStruct, XmlNsStruct } = libxml;
  const type = XmlNodeStruct.type(reparented);
  const doc = XmlNodeStruct.doc(reparented);

  if (type !== Node.ATTRIBUTE_NODE && type !== Node.ELEMENT_NODE) return;

  const reparentedNs = XmlNodeStruct.namespace(reparented);
  if (!reparentedNs || !XmlNsStruct.prefix_(reparentedNs)) {
    const [name, prefix] = libxml.xmlSplitQName2(XmlNodeStruct.name_(reparented));

    if (type === Node.ATTRIBUTE_NODE) {
      if (prefix === null || prefix === "xmlns") return;
    }

    const ns = libxml.xmlSearchNs(doc, reparented, prefix);

    if (ns) {
      libxml.xmlNodeSetName(reparented, name);
      libxml.xmlSetNs(reparented, ns);
    }
  }

  const parent = XmlNodeStruct.parent(reparented);
  if (type !== Node.ELEMENT_NODE || !parent) return;

  if (
    !XmlNodeStruct.namespace(reparented) &&
    doc !== parent &&
    (rbDocument as Document).namespaceInheritance === true
  ) {
    libxml.xmlSetNs(reparented, XmlNodeStruct.namespace(parent));
  }

  if (XmlNodeStruct.nsDef(reparented)) {
    let curr = XmlNodeStruct.nsDef(reparented);
    let prev = 0;

    while (curr) {
      const ns = libxml.xmlSearchNs(
        doc,
        parent,
        XmlNsStruct.prefix_(curr) ? XmlNsStruct.prefix(curr) : null,
      );
      if (ns && ns !== curr && XmlNsStruct.href(ns) === XmlNsStruct.href(curr)) {
        if (prev) {
          XmlNsStruct.setNext(prev, XmlNsStruct.next(curr));
        } else {
          XmlNodeStruct.setNsDef(reparented, XmlNsStruct.next(curr));
        }
        nokoXmlDocumentPinNamespace(curr, doc);
      } else {
        prev = curr;
      }
      curr = XmlNsStruct.next(curr);
    }
  }

  const currentNs = XmlNodeStruct.namespace(reparented);
  if (currentNs) {
    const prefix = XmlNsStruct.prefix_(currentNs) ? XmlNsStruct.prefix(currentNs) : null;
    const ns = libxml.xmlSearchNs(doc, reparented, prefix);
    if (
      ns &&
      ns !== currentNs &&
      (XmlNsStruct.prefix_(ns) ? XmlNsStruct.prefix(ns) : null) === prefix &&
      XmlNsStruct.href(ns) === XmlNsStruct.href(currentNs)
    ) {
      libxml.xmlSetNs(reparented, ns);
    }
  }

  if (!XmlNodeStruct.namespace(reparented)) return;

  let child = XmlNodeStruct.children(reparented);
  while (child) {
    relinkNamespace(child, rbDocument);
    child = XmlNodeStruct.next(child);
  }

  if (type === Node.ELEMENT_NODE) {
    let attr = XmlNodeStruct.properties(reparented);
    while (attr) {
      relinkNamespace(attr, rbDocument);
      attr = XmlNodeStruct.next(attr);
    }
  }
}

/** @internal */
function xmlReplaceNodeWrapper(pivot: number, newNode: number): number {
  const libxml = Nokogiri.LibXml2!;
  const { next, prev, type } = libxml.XmlTreeCommonStruct;

  let retval = libxml.xmlReplaceNode(pivot, newNode);

  if (retval === pivot) {
    retval = newNode;
  }

  if (retval && type(retval) === Node.TEXT_NODE) {
    if (prev(retval) && type(prev(retval)) === Node.TEXT_NODE) {
      retval = libxml.xmlTextMerge(prev(retval), retval);
    }
    if (next(retval) && type(next(retval)) === Node.TEXT_NODE) {
      retval = libxml.xmlTextMerge(retval, next(retval));
    }
  }

  return retval;
}

/** @internal */
function nokoXmlNodeProcessXincludeSubtree(cNode: number, cFlags: number): void {
  const rbErrors: SyntaxError[] = [];
  const handlerState = { userData: 0, handler: 0 };

  nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrors, nokoErrorArrayPusher);

  const status = Nokogiri.LibXml2!.xmlXIncludeProcessTreeFlags(cNode, cFlags);

  nokoStructuredErrorFuncRestore(handlerState);

  if (status < 0) {
    const exception = SyntaxError.aggregate(rbErrors);

    if (exception !== null) {
      throw exception;
    } else {
      throw new RuntimeError("Could not perform xinclude substitution");
    }
  }
}

/** @internal */
function nokoXmlNodeXincludeElementP(cNode: number): boolean {
  const { XmlNodeStruct, XmlNsStruct, XmlTreeCommonStruct } = Nokogiri.LibXml2!;
  return (
    XmlTreeCommonStruct.type(cNode) === Node.ELEMENT_NODE &&
    XmlTreeCommonStruct.name_(cNode) === "include" &&
    XmlNodeStruct.namespace(cNode) !== 0 &&
    ["http://www.w3.org/2001/XInclude", "http://www.w3.org/2003/XInclude"].includes(
      XmlNsStruct.href(XmlNodeStruct.namespace(cNode)),
    )
  );
}

/** @internal */
function raiseIfAncestorOfSelf(self: number): void {
  const { name_, parent } = Nokogiri.LibXml2!.XmlTreeCommonStruct;
  for (let ancestor = parent(self); ancestor; ancestor = parent(ancestor)) {
    if (self === ancestor) {
      throw new RuntimeError(`cycle detected: node '${name_(self)}' is an ancestor of itself`);
    }
  }
}

/** @internal */
function reparentNodeWith(
  pivotObj: Node,
  reparenteeObj: Node,
  prf: (pivot: number, reparentee: number) => number,
): Node {
  const libxml = Nokogiri.LibXml2!;
  const { doc, next, type } = libxml.XmlTreeCommonStruct;
  const { XmlNodeStruct, XmlNsStruct } = libxml;
  let originalNsPrefixIsDefault = false;

  if (!(reparenteeObj instanceof Node)) {
    throw new ArgumentError("node must be a Nokogiri::XML::Node");
  }
  if (reparenteeObj instanceof XML.Document) {
    throw new ArgumentError("node must be a Nokogiri::XML::Node");
  }

  let reparentee = reparenteeObj.pointerId;
  const pivot = pivotObj.pointerId;

  const parent = prf === libxml.xmlAddChild ? pivot : libxml.XmlTreeCommonStruct.parent(pivot);

  ok: if (parent) {
    switch (type(parent)) {
      case Node.DOCUMENT_NODE:
      case Node.HTML_DOCUMENT_NODE:
        switch (type(reparentee)) {
          case Node.ELEMENT_NODE:
          case Node.PI_NODE:
          case Node.COMMENT_NODE:
          case Node.DOCUMENT_TYPE_NODE:
          case Node.TEXT_NODE:
          case Node.CDATA_SECTION_NODE:
          case Node.ENTITY_REF_NODE:
            break ok;
        }
        break;
      case Node.DOCUMENT_FRAG_NODE:
      case Node.ENTITY_REF_NODE:
      case Node.ELEMENT_NODE:
        switch (type(reparentee)) {
          case Node.ELEMENT_NODE:
          case Node.PI_NODE:
          case Node.COMMENT_NODE:
          case Node.TEXT_NODE:
          case Node.CDATA_SECTION_NODE:
          case Node.ENTITY_REF_NODE:
            break ok;
        }
        break;
      case Node.ATTRIBUTE_NODE:
        switch (type(reparentee)) {
          case Node.TEXT_NODE:
          case Node.ENTITY_REF_NODE:
            break ok;
        }
        break;
    }

    throw new ArgumentError(`cannot reparent ${rbObjClassname(reparenteeObj)} there`);
  }

  const originalReparentee = reparentee;

  if (doc(reparentee) !== doc(pivot) || type(reparentee) === Node.TEXT_NODE) {
    if (type(reparentee) === Node.TEXT_NODE) {
      (reparenteeObj.document as Document).nodeCache.delete(reparentee);
    }

    const originalNs = XmlNodeStruct.namespace(reparentee);
    if (originalNs && !XmlNsStruct.prefix_(originalNs)) originalNsPrefixIsDefault = true;

    nokoXmlDocumentPinNode(reparentee);

    if (!(reparentee = libxml.xmlDocCopyNode(reparentee, doc(pivot), 1))) {
      throw new RuntimeError("Could not reparent node (xmlDocCopyNode)");
    }

    const ns = XmlNodeStruct.namespace(reparentee);
    if (originalNsPrefixIsDefault && ns && XmlNsStruct.prefix_(ns)) {
      libxml.free(XmlNsStruct.prefix_(ns));
      XmlNsStruct.setPrefix(ns, 0);
    }
  }

  libxml.xmlUnlinkNode(originalReparentee);

  const nextText = next(pivot);
  if (
    prf !== libxml.xmlAddPrevSibling &&
    prf !== libxml.xmlAddNextSibling &&
    prf !== libxml.xmlAddChild &&
    type(reparentee) === Node.TEXT_NODE &&
    nextText &&
    type(nextText) === Node.TEXT_NODE
  ) {
    const newNextText = libxml.xmlDocCopyNode(nextText, doc(pivot), 1);

    libxml.xmlUnlinkNode(nextText);
    nokoXmlDocumentPinNode(nextText);

    libxml.xmlAddNextSibling(pivot, newNextText);
  }

  const reparented = prf(pivot, reparentee);
  if (!reparented) throw new RuntimeError("Could not reparent node");

  (reparenteeObj as { _node: Node["_node"] })._node = libxml.createNode(reparented);
  reparenteeObj.document = pivotObj.document;
  const reparentedObj = nokoXmlNodeWrap(null, reparented, pivotObj.document);

  reparentedObj.decorateBang();

  raiseIfAncestorOfSelf(reparented);

  relinkNamespace(reparented, pivotObj.document);

  return reparentedObj;
}

/** @internal */
export const unlinkedNodes = new Map<number, Set<number>>();

/** @internal */
export function nokoXmlDocumentPinNode(node: number): void {
  const doc = Nokogiri.LibXml2!.XmlTreeCommonStruct.doc(node);
  let tuple = unlinkedNodes.get(doc);
  if (tuple === undefined) unlinkedNodes.set(doc, (tuple = new Set()));
  tuple.add(node);
}

/** @internal */
export function nokoXmlDocumentPinNamespace(ns: number, doc: number): void {
  let tuple = unlinkedNodes.get(doc);
  if (tuple === undefined) unlinkedNodes.set(doc, (tuple = new Set()));
  tuple.add(ns);
}

/** @internal */
export function nokoXmlDocumentUnwrap(rbDocument: Document): object {
  if (!(rbDocument instanceof XML.Document)) {
    const type =
      (rbDocument as unknown) instanceof Node ? "xmlNode" : rbBuiltinClassName(rbDocument);
    throw new TypeError(`wrong argument type ${type} (expected xmlDoc)`);
  }
  const cDocument = (rbDocument as unknown as { _doc?: object | null })._doc;
  if (cDocument == null) {
    throw new RuntimeError(
      `Uninitialized ${rbModName(rbObjClass(rbDocument))} struct (null data pointer)`,
    );
  }
  return cDocument;
}

/** @internal */
export function nokoXmlNodeWrap(
  rbClass: { prototype: object } | null,
  cNode: number,
  rbDocument: unknown,
): Node {
  const type = Nokogiri.LibXml2!.XmlTreeCommonStruct.type(cNode);
  if (type === Node.DOCUMENT_NODE || type === Node.HTML_DOCUMENT_NODE) {
    return rbDocument as Node;
  }

  const nodeHasADocument = rbDocument !== null;

  const rbNode = nodeHasADocument ? (rbDocument as Document).nodeCache.get(cNode) : undefined;
  if (rbNode !== undefined) return rbNode as Node;

  if (rbClass == null) {
    switch (type) {
      case Node.ELEMENT_NODE:
        rbClass = XML.Element;
        break;
      case Node.TEXT_NODE:
        rbClass = XML.Text;
        break;
      case Node.ATTRIBUTE_NODE:
        rbClass = XML.Attr;
        break;
      case Node.ENTITY_REF_NODE:
        rbClass = XML.EntityReference;
        break;
      case Node.COMMENT_NODE:
        rbClass = XML.Comment;
        break;
      case Node.DOCUMENT_FRAG_NODE:
        rbClass = XML.DocumentFragment;
        break;
      case Node.PI_NODE:
        rbClass = XML.ProcessingInstruction;
        break;
      case Node.ENTITY_DECL:
        rbClass = XML.EntityDecl;
        break;
      case Node.CDATA_SECTION_NODE:
        rbClass = XML.CDATA;
        break;
      case Node.DTD_NODE:
        rbClass = XML.DTD;
        break;
      case Node.ATTRIBUTE_DECL:
        rbClass = XML.AttributeDecl;
        break;
      case Node.ELEMENT_DECL:
        rbClass = XML.ElementDecl;
        break;
      default:
        rbClass = Node;
    }
  }

  const rbNewNode = Object.create(rbClass.prototype) as {
    _node: unknown;
    document: unknown;
  } & Node;
  rbNewNode._node = Nokogiri.LibXml2!.createNode(cNode);
  rbNewNode.document = rbDocument;

  if (nodeHasADocument) {
    (rbDocument as Document).nodeCache.set(cNode, rbNewNode);
    (rbDocument as Document).decorate(rbNewNode);
  }

  return rbNewNode;
}

/** @internal */
function nokoXmlNodeAttrs(cNode: number, rbDocument: unknown): Attr[] {
  const { XmlNodeStruct, XmlTreeCommonStruct } = Nokogiri.LibXml2!;
  const rbProperties: Attr[] = [];
  const type = XmlTreeCommonStruct.type(cNode);
  if (type === Node.DOCUMENT_NODE || type === Node.HTML_DOCUMENT_NODE) return rbProperties;

  let cProperty = XmlNodeStruct.properties(cNode);
  while (cProperty) {
    rbProperties.push(nokoXmlNodeWrap(null, cProperty, rbDocument) as Attr);
    cProperty = XmlNodeStruct.next(cProperty);
  }

  return rbProperties;
}

/** @internal */
export function nokoXmlNamespaceWrap(cNamespace: number, cDocument: unknown): Namespace {
  const nodeHasADocument = cDocument != null;

  let rbNamespace = nodeHasADocument
    ? ((cDocument as Document).nodeCache.get(cNamespace) as Namespace | undefined)
    : undefined;
  if (rbNamespace !== undefined) return rbNamespace;

  const libxml = Nokogiri.LibXml2!;
  rbNamespace = new Namespace(
    {
      prefix: libxml.XmlNsStruct.prefix_(cNamespace) ? libxml.XmlNsStruct.prefix(cNamespace) : null,
      href: libxml.XmlNsStruct.href(cNamespace),
      nsPtr: cNamespace,
    },
    cDocument,
  );
  if (nodeHasADocument) {
    (cDocument as Document).nodeCache.set(cNamespace, rbNamespace);
  }

  return rbNamespace;
}

Object.defineProperty(
  Node.prototype,
  "nodeName",
  Object.getOwnPropertyDescriptor(Node.prototype, "name")!,
);
Node.prototype.addNamespace = Node.prototype.addNamespaceDefinition;
Node.prototype.hasAttribute = Node.prototype.isKey;

include(Node, PPNode);
include(Node, Searchable);
include(Node, ClassResolver);
XML.Node = Node;

import { Nokogiri } from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { XmlElement, XmlNode } from "libxml2-wasm";
import { Attributes } from "./attributes.js";
import type { Attr } from "./attr.js";
import { type Document, registry } from "./document.js";
import { Error } from "./error.js";
import { Context } from "./xpath/context.js";
import type { Object as XPathObject } from "./xpath/object.js";

/** @noRailsEquivalent PERMANENT */
export const libxml2Globals = { xmlSaveNoEmptyTags: false };

/** @noRailsEquivalent PERMANENT */
const managed: Map<number, Node> = new Map();

export interface Node extends Omit<Enumerable<Node>, "each" | "first" | "find"> {
  child: Node | null;
  isChild(): boolean;
  isChildren(): boolean;
  eachChild(block: (node: Node) => void): null;
}

export class Node {
  static readonly ELEMENT_NODE = 1;
  static readonly ATTRIBUTE_NODE = 2;
  static readonly TEXT_NODE = 3;
  static readonly CDATA_SECTION_NODE = 4;
  static readonly ENTITY_REF_NODE = 5;
  static readonly COMMENT_NODE = 8;
  static readonly DOCUMENT_NODE = 9;
  static readonly HTML_DOCUMENT_NODE = 13;
  static readonly DOCB_DOCUMENT_NODE: number | null = null;
  static readonly SPACE_DEFAULT = 0;
  static readonly SPACE_PRESERVE = 1;
  static readonly SPACE_NOT_INHERIT = -1;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _xnode!: XmlNode;

  constructor(xnode: XmlNode) {
    const node = managed.get((xnode as unknown as { _nodePtr: number })._nodePtr);
    if (node != null) return node;
    this._xnode = xnode;
  }

  static new(name: unknown, content: string | null = null): Node {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = LibXml2.xmlNewDocNode(0, 0, String(name));
    const node = new Node(LibXml2.createNode(xnode));
    managed.set(xnode, node);
    if (content != null) node.content = content;
    return node;
  }

  context(nslist: string | unknown[] | Record<string, string> | null = null): Context {
    if (!this.doc) {
      throw new TypeError("A node must belong to a document before a xpath context can be created");
    }
    const context = new Context(this.doc);
    context.node = this;
    context.registerNamespacesFromNode(this);
    context.registerNamespacesFromNode(this.doc.root);
    if (nslist != null) context.registerNamespaces(nslist);
    return context;
  }

  find(
    xpath: string,
    nslist: string | unknown[] | Record<string, string> | null = null,
  ): XPathObject {
    return this.context(nslist).find(xpath);
  }

  findFirst(
    xpath: string,
    nslist: string | unknown[] | Record<string, string> | null = null,
  ): Node | null {
    return this.find(xpath, nslist).first;
  }

  isParent(): boolean {
    return !(this.parent == null);
  }

  isFirst(): boolean {
    return !(this.first == null);
  }

  children(): Node[] {
    return this.toA();
  }

  isLast(): boolean {
    return !(this.last == null);
  }

  isDocument(): boolean {
    return this.nodeType === Node.DOCUMENT_NODE;
  }

  get first(): Node | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xchild = LibXml2.XmlTreeCommonStruct.children(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xchild) return new Node(LibXml2.createNode(xchild));
    else return null;
  }

  get last(): Node | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xlast = LibXml2.XmlTreeCommonStruct.last(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xlast) return new Node(LibXml2.createNode(xlast));
    else return null;
  }

  get parent(): Node | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xparent = LibXml2.XmlTreeCommonStruct.parent(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xparent) return new Node(LibXml2.createNode(xparent));
    else return null;
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
  append(obj: unknown): this {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = (this._xnode as unknown as { _nodePtr: number })._nodePtr;

    if (obj instanceof Node) {
      const xtarget = (obj._xnode as unknown as { _nodePtr: number })._nodePtr;
      const xtargetDoc = LibXml2.XmlTreeCommonStruct.doc(xtarget);
      if (xtargetDoc !== 0 && xtargetDoc !== LibXml2.XmlTreeCommonStruct.doc(xnode)) {
        throw new Error(
          "Nodes belong to different documents.  You must first import the node by calling LibXML::XML::Document.import",
        );
      }
      LibXml2.xmlUnlinkNode(xtarget);
      managed.delete(xtarget);
      LibXml2.xmlAddChild(xnode, xtarget);
    } else {
      LibXml2.xmlAddChild(
        xnode,
        LibXml2.xmlNewDocText(LibXml2.XmlTreeCommonStruct.doc(xnode), String(obj)),
      );
    }
    return this;
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
  get baseUri(): string | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xdoc = LibXml2.XmlTreeCommonStruct.doc(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xdoc === 0) return null;
    return LibXml2.XmlNsStruct.next(xdoc + 72) ? LibXml2.XmlNsStruct.href(xdoc + 64) : null;
  }

  get doc(): Document | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xdoc = LibXml2.XmlTreeCommonStruct.doc(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xdoc === 0) return null;
    return registry.get(LibXml2.XmlDocument.getInstance(xdoc)) ?? null;
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
  isEmpty(): boolean {
    if (!this.isText() && !this.isCdata()) return false;
    return /^[ \t\n\r]*$/.test(this.content ?? "");
  }

  eql(other: unknown): boolean {
    if (this === other) {
      return true;
    } else if (other == null) {
      return false;
    } else {
      if (!(other instanceof Node)) {
        throw new TypeError(
          `wrong argument type ${rbObjClassname(other)} (expected LibXML::XML::Node)`,
        );
      }
      return (
        (this._xnode as unknown as { _nodePtr: number })._nodePtr ===
        (other._xnode as unknown as { _nodePtr: number })._nodePtr
      );
    }
  }

  equals(other: unknown): boolean {
    return this.eql(other);
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
  get spacePreserve(): number {
    let xnode: XmlNode | null = this._xnode;
    while (xnode != null) {
      if (xnode instanceof Nokogiri.LibXml2!.XmlElement) {
        const space = xnode.attr("space", "xml")?.value;
        if (space === "preserve") return Node.SPACE_PRESERVE;
        if (space === "default") return Node.SPACE_DEFAULT;
      }
      xnode = xnode.parent;
    }
    return Node.SPACE_NOT_INHERIT;
  }

  set spacePreserve(value: unknown) {
    (this._xnode as XmlElement).setAttr("space", value === false ? "default" : "preserve", "xml");
  }

  toString(options: { indent?: boolean } | null = null): string {
    let indent = true;

    if (options != null) {
      if (options.indent === false) indent = false;
    }

    return Nokogiri.LibXml2!.XmlElement.prototype.toString.call(this._xnode, {
      format: indent,
      noEmptyTags: libxml2Globals.xmlSaveNoEmptyTags,
    });
  }

  get name(): string | null {
    const xnode = this._xnode;
    return "name" in xnode && typeof xnode.name === "string" ? xnode.name : null;
  }

  get content(): string | null {
    return this._xnode.content ?? null;
  }

  /** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
  set content(content: string) {
    const encodedContent = content
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/\r/g, "&#13;");
    Nokogiri.LibXml2!.xmlNodeSetContent(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
      encodedContent,
    );
  }

  get nodeType(): number | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = this._xnode;
    if (xnode instanceof LibXml2.XmlElement) return Node.ELEMENT_NODE;
    if (xnode instanceof LibXml2.XmlAttribute) return Node.ATTRIBUTE_NODE;
    if (xnode instanceof LibXml2.XmlCData) return Node.CDATA_SECTION_NODE;
    if (xnode instanceof LibXml2.XmlText) return Node.TEXT_NODE;
    if (xnode instanceof LibXml2.XmlEntityReference) return Node.ENTITY_REF_NODE;
    if (xnode instanceof LibXml2.XmlComment) return Node.COMMENT_NODE;
    return null;
  }

  isAttributes(): boolean {
    return this.attributes.length > 0;
  }

  get attributes(): Attributes {
    const xnode = this._xnode;
    return new Attributes(xnode instanceof Nokogiri.LibXml2!.XmlElement ? xnode : null);
  }

  each(block: (node: Node) => void): null {
    const xnode = this._xnode;
    let xcurrent = xnode instanceof Nokogiri.LibXml2!.XmlElement ? xnode.firstChild : null;
    while (xcurrent !== null) {
      const xnext = xcurrent.next;
      block(new Node(xcurrent));
      xcurrent = xnext;
    }
    return null;
  }

  eachAttr(block: (attr: Attr) => void): void {
    this.attributes.each((attr) => {
      block(attr);
    });
  }

  isAttribute(): boolean {
    return this.nodeType === Node.ATTRIBUTE_NODE;
  }

  isCdata(): boolean {
    return this.nodeType === Node.CDATA_SECTION_NODE;
  }

  isComment(): boolean {
    return this.nodeType === Node.COMMENT_NODE;
  }

  isElement(): boolean {
    return this.nodeType === Node.ELEMENT_NODE;
  }

  isEntityRef(): boolean {
    return this.nodeType === Node.ENTITY_REF_NODE;
  }

  isText(): boolean {
    return this.nodeType === Node.TEXT_NODE;
  }
}

Node.prototype.isChild = Node.prototype.isFirst;
Node.prototype.isChildren = Node.prototype.isFirst;
Object.defineProperty(
  Node.prototype,
  "child",
  Object.getOwnPropertyDescriptor(Node.prototype, "first")!,
);
Node.prototype.eachChild = Node.prototype.each;

include(Node, Enumerable);

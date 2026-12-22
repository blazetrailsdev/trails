import { Nokogiri } from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { rbObjAsString, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { XmlNode } from "libxml2-wasm";
import { Attributes } from "./attributes.js";
import type { Attr } from "./attr.js";
import { type Document, registry } from "./document.js";
import { Error } from "./error.js";
import { Context } from "./xpath/context.js";
import type { Object as XPathObject } from "./xpath/object.js";

/** @noRailsEquivalent PERMANENT */
export const libxml2Globals = { xmlSaveNoEmptyTags: false };

/** @noRailsEquivalent PERMANENT */
const managed: Map<number, Set<WeakRef<Node>>> = new Map();

/** @noRailsEquivalent PERMANENT */
const managedFinalizer = new FinalizationRegistry(
  ({ xnode, ref }: { xnode: number; ref: WeakRef<Node> }) => {
    const LibXml2 = Nokogiri.LibXml2!;
    const refs = managed.get(xnode);
    if (refs == null || !refs.delete(ref)) return;
    if (refs.size === 0) managed.delete(xnode);
    if (LibXml2.XmlTreeCommonStruct.doc(xnode) !== 0) return;
    let xroot = xnode;
    while (LibXml2.XmlTreeCommonStruct.parent(xroot) !== 0) {
      xroot = LibXml2.XmlTreeCommonStruct.parent(xroot);
    }
    const xnodes: number[] = [];
    const stack = [xroot];
    while (stack.length > 0) {
      const xcurrent = stack.pop()!;
      xnodes.push(xcurrent);
      const xprops =
        LibXml2.XmlTreeCommonStruct.type(xcurrent) === Node.ELEMENT_NODE
          ? LibXml2.XmlNodeStruct.properties(xcurrent)
          : 0;
      for (let x = xprops; x !== 0; x = LibXml2.XmlTreeCommonStruct.next(x)) stack.push(x);
      for (let x = LibXml2.XmlTreeCommonStruct.children(xcurrent); x !== 0;) {
        stack.push(x);
        x = LibXml2.XmlTreeCommonStruct.next(x);
      }
    }
    if (xnodes.some((x) => [...(managed.get(x) ?? [])].some((r) => r.deref() != null))) return;
    for (const x of xnodes) managed.delete(x);
    LibXml2.xmlFreeNode(xroot);
  },
);

/** @noRailsEquivalent PERMANENT */
const XML_SAVE_FORMAT = 1;

/** @noRailsEquivalent PERMANENT */
const XML_SAVE_NO_EMPTY = 4;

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
  _xnode!: XmlNode;

  constructor(xnode: XmlNode) {
    const LibXml2 = Nokogiri.LibXml2!;
    const ptr = (xnode as unknown as { _nodePtr: number })._nodePtr;
    for (const ref of managed.get(ptr) ?? []) {
      const node = ref.deref();
      if (node != null) return node;
    }
    this._xnode = xnode;
    if (LibXml2.XmlTreeCommonStruct.doc(ptr) === 0) rxmlNodeManage(ptr, this);
  }

  /** @missingRailsArgs new — CONVERGEABLE libxml-ruby-node-new-namespace-arg */
  static new(name: unknown, content: string | null = null): Node {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = LibXml2.xmlNewDocNode(0, 0, rbObjAsString(name));
    if (xnode === 0) throw new Error("xmlNewNode failed");
    const node = new Node(LibXml2.createNode(xnode));
    if (content != null) node.content = content;
    return node;
  }

  clone(): Node | null {
    return this.copy(false);
  }

  dup(): Node | null {
    return this.copy(false);
  }

  copy(deep: boolean | null): Node | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const recursive = deep == null || deep === false ? 0 : 1;
    const xnode = (this._xnode as unknown as { _nodePtr: number })._nodePtr;

    const xcopy = LibXml2.xmlCopyNode(xnode, recursive);

    if (xcopy) return new Node(LibXml2.createNode(xcopy));
    else return null;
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

  get parent(): Node | Document | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xparent = LibXml2.XmlTreeCommonStruct.parent(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (!xparent) return null;
    if (
      LibXml2.XmlTreeCommonStruct.type(xparent) === Node.DOCUMENT_NODE ||
      LibXml2.XmlTreeCommonStruct.type(xparent) === Node.HTML_DOCUMENT_NODE
    ) {
      return registry.get(LibXml2.XmlDocument.getInstance(xparent)) ?? null;
    }
    return new Node(LibXml2.createNode(xparent));
  }

  /** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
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
      for (const ref of managed.get(xtarget) ?? []) {
        if (ref.deref() === obj) managed.get(xtarget)!.delete(ref);
      }
      if (managed.get(xtarget)?.size === 0) managed.delete(xtarget);
      managedFinalizer.unregister(obj);
      const xresult = LibXml2.xmlAddChild(xnode, xtarget);
      if (!xresult) throw new Error("xmlAddChild failed");
      obj._xnode = LibXml2.createNode(xresult);
      if (LibXml2.XmlTreeCommonStruct.doc(xresult) === 0) rxmlNodeManage(xresult, obj);
    } else {
      const str = rbObjAsString(obj);
      if (this.isText() || this.isCdata() || this.isComment()) {
        LibXml2.xmlNodeSetContent(xnode, (this.content ?? "") + str);
      } else {
        LibXml2.xmlAddChild(
          xnode,
          LibXml2.xmlNewDocText(LibXml2.XmlTreeCommonStruct.doc(xnode), str),
        );
      }
    }
    return this;
  }

  /** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
  get baseUri(): string | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = (this._xnode as unknown as { _nodePtr: number })._nodePtr;
    const xdoc = LibXml2.XmlTreeCommonStruct.doc(xnode);
    if (xdoc === 0) return null;

    let oldbase: string | null = null;
    let cur: XmlNode | null = this._xnode;
    while (cur != null) {
      if (cur instanceof LibXml2.XmlElement) {
        let base = cur.attr("base", "xml")?.value ?? null;
        if (base != null) {
          if (oldbase != null) base = xmlBuildURI(oldbase, base);
          oldbase = base;
          if (
            oldbase.startsWith("http://") ||
            oldbase.startsWith("ftp://") ||
            oldbase.startsWith("urn:")
          ) {
            return oldbase;
          }
        }
      }
      cur = cur.parent;
    }
    const url = LibXml2.XmlNsStruct.next(xdoc + 72) ? LibXml2.XmlNsStruct.href(xdoc + 64) : null;
    if (url != null) {
      if (oldbase == null) return url;
      return xmlBuildURI(oldbase, url);
    }
    return oldbase;
  }

  get doc(): Document | null {
    const LibXml2 = Nokogiri.LibXml2!;
    const xdoc = LibXml2.XmlTreeCommonStruct.doc(
      (this._xnode as unknown as { _nodePtr: number })._nodePtr,
    );
    if (xdoc === 0) return null;
    return registry.get(LibXml2.XmlDocument.getInstance(xdoc)) ?? null;
  }

  /** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
  isEmpty(): boolean {
    if (!this.isText() && !this.isCdata()) return false;
    return /^[ \t\n\r]*$/.test(this.content ?? "");
  }

  isBlank(): boolean {
    return this.isEmpty();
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

  /** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
  get spacePreserve(): number {
    if (!(this._xnode instanceof Nokogiri.LibXml2!.XmlElement)) return Node.SPACE_NOT_INHERIT;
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
    if (!(this._xnode instanceof Nokogiri.LibXml2!.XmlElement)) return;
    this._xnode.setAttr("space", value === false ? "default" : "preserve", "xml");
  }

  /** @missingRailsArgs toS — CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
  toString(options: { indent?: boolean } | null = null): string {
    let indent = true;

    if (options != null) {
      if (options.indent === false) indent = false;
    }

    const LibXml2 = Nokogiri.LibXml2!;
    const handler = new LibXml2.XmlStringOutputBufferHandler();
    const output = LibXml2.xmlSaveToIO(
      handler,
      "UTF-8",
      (indent ? XML_SAVE_FORMAT : 0) | (libxml2Globals.xmlSaveNoEmptyTags ? XML_SAVE_NO_EMPTY : 0),
    );
    LibXml2.xmlSaveTree(output, (this._xnode as unknown as { _nodePtr: number })._nodePtr);
    LibXml2.xmlSaveClose(output);
    return handler.result;
  }

  get name(): string | null {
    const xnode = this._xnode;
    return "name" in xnode && typeof xnode.name === "string" ? xnode.name : null;
  }

  get content(): string | null {
    return this._xnode.content ?? null;
  }

  /** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
  set content(content: string) {
    if (typeof content !== "string") {
      throw new TypeError(`wrong argument type ${rbObjClassname(content)} (expected String)`);
    }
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

  get attributes(): Attributes {
    const xnode = this._xnode;
    const attributes = new Attributes(xnode instanceof Nokogiri.LibXml2!.XmlElement ? xnode : null);
    attributes._owner = this;
    return attributes;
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

  isAttributes(): boolean {
    return this.attributes.length > 0;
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
  ): XPathObject | boolean | number | string {
    return this.context(nslist).find(xpath);
  }

  findFirst(
    xpath: string,
    nslist: string | unknown[] | Record<string, string> | null = null,
  ): Node | Attr | null {
    return (this.find(xpath, nslist) as XPathObject).first;
  }

  eachAttr(block: (attr: Attr) => void): void {
    this.attributes.each((attr) => {
      block(attr);
    });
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

  isAttribute(): boolean {
    return this.nodeType === Node.ATTRIBUTE_NODE;
  }

  isCdata(): boolean {
    return this.nodeType === Node.CDATA_SECTION_NODE;
  }

  isComment(): boolean {
    return this.nodeType === Node.COMMENT_NODE;
  }

  isDocument(): boolean {
    return this.nodeType === Node.DOCUMENT_NODE;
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

/** @noRailsEquivalent PERMANENT */
function rxmlNodeManage(xnode: number, node: Node): void {
  const ref = new WeakRef(node);
  if (!managed.has(xnode)) managed.set(xnode, new Set());
  managed.get(xnode)!.add(ref);
  managedFinalizer.register(node, { xnode, ref }, node);
}

/** @noRailsEquivalent CONVERGEABLE libxml-ruby-libxml2-wasm-node-c-functions */
function xmlBuildURI(uri: string, base: string): string {
  try {
    return new URL(uri, base).href;
  } catch {
    if (/^[a-z][a-z0-9+.-]*:/i.test(uri) || uri.startsWith("/")) return uri;
    return base.slice(0, base.lastIndexOf("/") + 1) + uri;
  }
}

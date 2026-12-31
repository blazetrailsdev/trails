import { Nokogiri } from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";
import { Enumerable, reduce } from "@blazetrails/ruby-compat/enumerable";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import type { XmlAttribute } from "libxml2-wasm";
import { type Document, registry } from "./document.js";
import { Node } from "./node.js";

export interface Attr extends Omit<Enumerable<Attr>, "each" | "toA" | "toH"> {
  eachAttr(blk: (attr: Attr) => void): null;
  each(blk: (attr: Attr) => void): null;
}

export class Attr {
  private readonly _xattr: XmlAttribute;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _owner: Node | null = null;

  constructor(xattr: XmlAttribute) {
    this._xattr = xattr;
  }

  get child(): Node | null {
    const libxml = Nokogiri.LibXml2!;
    const xchild = libxml.XmlTreeCommonStruct.children(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
    if (xchild === 0) return null;
    else return new Node(libxml.createNode(xchild));
  }

  get doc(): Document | null {
    const xdoc = this._xattr.doc;
    if (xdoc == null) return null;
    else return registry.get(xdoc) ?? null;
  }

  get last(): Node | null {
    const libxml = Nokogiri.LibXml2!;
    const xlast = libxml.XmlTreeCommonStruct.last(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
    if (xlast === 0) return null;
    else return new Node(libxml.createNode(xlast));
  }

  get name(): string {
    return this._xattr.name;
  }

  get value(): string {
    return this._xattr.value;
  }

  get nodeType(): number {
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.type(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
  }

  get parent(): Node | null {
    const libxml = Nokogiri.LibXml2!;
    const xparent = libxml.XmlTreeCommonStruct.parent(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
    if (xparent === 0) return null;
    else return new Node(libxml.createNode(xparent));
  }

  get prev(): Attr | null {
    const libxml = Nokogiri.LibXml2!;
    const xprev = libxml.XmlTreeCommonStruct.prev(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
    if (xprev === 0) return null;
    const prev = new Attr(libxml.createNode(xprev) as XmlAttribute);
    prev._owner = this._owner;
    return prev;
  }

  isChild(): boolean {
    throw new NoMethodError("undefined method 'children' for an instance of LibXML::XML::Attr");
  }

  isDoc(): boolean {
    return !(this.doc == null);
  }

  isLast(): boolean {
    return this.last == null;
  }

  isNext(): boolean {
    return !(this.next == null);
  }

  get next(): Attr | null {
    const libxml = Nokogiri.LibXml2!;
    const xnext = libxml.XmlTreeCommonStruct.next(
      (this._xattr as XmlAttribute & { _nodePtr: number })._nodePtr,
    );
    if (xnext === 0) return null;
    const next = new Attr(libxml.createNode(xnext) as XmlAttribute);
    next._owner = this._owner;
    return next;
  }

  isParent(): boolean {
    return !(this.parent == null);
  }

  isPrev(): boolean {
    return !(this.prev == null);
  }

  /** @missingRailsRaise UnknownType — PERMANENT */
  nodeTypeName(): string {
    if (this.nodeType === Node.ATTRIBUTE_NODE) {
      return "attribute";
    } else {
      throw new NameError("uninitialized constant LibXML::XML::Attr::UnknownType");
    }
  }

  siblings(node: Attr | null, blk: (attr: Attr) => void): null {
    let n = node;
    if (n != null) {
      for (;;) {
        blk(n);
        if ((n = n.next) == null) break;
      }
    }
    return null;
  }

  eachSibling(blk: (attr: Attr) => void): null {
    return this.siblings(this, blk);
  }

  toH(): Record<string, string> {
    return reduce(this, {}, (h: Record<string, string>, a: Attr) => {
      hashAset(h, a.name, a.value);
      return h;
    }) as Record<string, string>;
  }

  toA(): [string, string][] {
    return reduce(this, [], (ary: [string, string][], a: Attr) => {
      ary.push([a.name, a.value]);
      return ary;
    }) as [string, string][];
  }

  toString(): string {
    return `${this.name} = ${this.value}`;
  }
}

Attr.prototype.eachAttr = Attr.prototype.eachSibling;
Attr.prototype.each = Attr.prototype.eachSibling;

include(Attr, Enumerable);

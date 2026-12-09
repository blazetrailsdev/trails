import { Nokogiri } from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";
import { Enumerable, reduce } from "@blazetrails/ruby-compat/enumerable";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import type { XmlAttribute } from "libxml2-wasm";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Enumerable` (attr.rb:6); the class/interface merge is how `include()` surfaces on the type side.
export interface Attr extends Omit<Enumerable<Attr>, "each" | "toA" | "toH"> {
  eachAttr(blk: (attr: Attr) => void): null;
  each(blk: (attr: Attr) => void): null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Enumerable` (attr.rb:6); the class/interface merge is how `include()` surfaces on the type side.
export class Attr {
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-invented-leading-underscore
   */
  private readonly _xattr: XmlAttribute;

  constructor(xattr: XmlAttribute) {
    this._xattr = xattr;
  }

  get name(): string {
    return this._xattr.name;
  }

  get value(): string {
    return this._xattr.value;
  }

  isNext(): boolean {
    return !(this.next == null);
  }

  get next(): Attr | null {
    const libxml = Nokogiri.LibXml2!;
    const xattr = this._xattr as unknown as { _nodePtr: number };
    const xnext = libxml.XmlTreeCommonStruct.next(xattr._nodePtr);
    if (xnext === 0) return null;
    else return new Attr(libxml.createNode(xnext) as XmlAttribute);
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
}

Attr.prototype.eachAttr = Attr.prototype.eachSibling;
Attr.prototype.each = Attr.prototype.eachSibling;

include(Attr, Enumerable);

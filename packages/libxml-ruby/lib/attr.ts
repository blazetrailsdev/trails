import { reduce } from "@blazetrails/ruby-compat/enumerable";
import type { XmlAttribute } from "libxml2-wasm";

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
    const xattrs = this._xattr.parent?.attrs ?? [];
    const index = xattrs.findIndex(
      (xattr) => xattr.name === this._xattr.name && xattr.namespaceUri === this._xattr.namespaceUri,
    );
    const xnext = index === -1 ? undefined : xattrs[index + 1];
    return xnext === undefined ? null : new Attr(xnext);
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

  eachAttr(blk: (attr: Attr) => void): null {
    return this.eachSibling(blk);
  }

  each(blk: (attr: Attr) => void): null {
    return this.eachSibling(blk);
  }

  toH(): Record<string, string> {
    return reduce(this, {}, (h: Record<string, string>, a: Attr) => {
      h[a.name] = a.value;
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

import { Attr } from "./attr.js";
import type { XmlElement } from "libxml2-wasm";
import type { Node } from "./node.js";

export class Attributes {
  private readonly _xnode: XmlElement | null;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _owner: Node | null = null;

  constructor(xnode: XmlElement | null) {
    this._xnode = xnode;
  }

  get length(): number {
    return this._xnode?.attrs.length ?? 0;
  }

  each(block: (attr: Attr) => void): this {
    for (const xattr of this._xnode?.attrs ?? []) {
      const attr = new Attr(xattr);
      attr._owner = this._owner;
      block(attr);
    }
    return this;
  }

  toH(): Record<string, string> {
    const hash: Record<string, string> = {};
    this.each((attr) => {
      hash[attr.name] = attr.value;
    });
    return hash;
  }
}

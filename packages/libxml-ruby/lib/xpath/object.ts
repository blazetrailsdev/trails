import type { XmlNode } from "libxml2-wasm";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { include } from "@blazetrails/ruby-compat/include";
import { Attr } from "../attr.js";
import { Node } from "../node.js";
import type { Context } from "./context.js";

export interface Object extends Omit<Enumerable<Node | Attr>, "each" | "first" | "toA"> {
  each(block: (node: Node | Attr) => void): this | null;
}

/** @noRailsEquivalent PERMANENT */
export class Object {
  readonly context: Context;
  private readonly _xnodes: XmlNode[];

  constructor(xnodes: XmlNode[], context: Context) {
    this._xnodes = xnodes;
    this.context = context;
  }

  each(block: (node: Node | Attr) => void): this | null {
    if (this.isEmpty()) return null;

    for (let i = 0; i < this._xnodes.length; i++) {
      block(rxmlXpathObjectTabref(this._xnodes, i)!);
    }
    return this;
  }

  isEmpty(): boolean {
    return this._xnodes.length === 0;
  }

  get first(): Node | Attr | null {
    if (this.isEmpty()) return null;
    return rxmlXpathObjectTabref(this._xnodes, 0);
  }

  get last(): Node | Attr | null {
    if (this.isEmpty()) return null;
    return rxmlXpathObjectTabref(this._xnodes, -1);
  }

  get length(): number {
    if (this.isEmpty()) return 0;
    return this._xnodes.length;
  }

  get size(): number {
    return this.length;
  }

  toA(): (Node | Attr)[] {
    const setAry: (Node | Attr)[] = [];
    for (let i = 0; i < this._xnodes.length; i++) {
      setAry.push(rxmlXpathObjectTabref(this._xnodes, i)!);
    }
    return setAry;
  }

  get(aref: number): Node | Attr | null {
    if (this.isEmpty()) return null;
    return rxmlXpathObjectTabref(this._xnodes, aref);
  }
}

include(Object, Enumerable);

/** @internal */
export function rxmlXpathObjectTabref(xnodes: XmlNode[], index: number): Node | Attr | null {
  if (index < 0) index = xnodes.length + index;

  if (index < 0 || index + 1 > xnodes.length) return null;

  const xnode = xnodes[index];
  if (xnode instanceof Nokogiri.LibXml2!.XmlAttribute) return new Attr(xnode);
  return new Node(xnode);
}

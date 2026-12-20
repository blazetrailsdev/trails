import type { XmlNode } from "libxml2-wasm";
import { Node } from "../node.js";
import type { Context } from "./context.js";

/** @noRailsEquivalent PERMANENT */
export class Object {
  readonly context: Context;
  private readonly _xnodes: XmlNode[];

  constructor(xnodes: XmlNode[], context: Context) {
    this._xnodes = xnodes;
    this.context = context;
  }

  each(block: (node: Node) => void): this {
    for (let i = 0; i < this.length; i++) block(this.get(i)!);
    return this;
  }

  isEmpty(): boolean {
    return this._xnodes.length === 0;
  }

  get first(): Node | null {
    if (this.isEmpty()) return null;
    return this.get(0);
  }

  get last(): Node | null {
    if (this.isEmpty()) return null;
    return this.get(-1);
  }

  get length(): number {
    if (this.isEmpty()) return 0;
    return this._xnodes.length;
  }

  get size(): number {
    return this.length;
  }

  toA(): Node[] {
    return this._xnodes.map((xnode) => new Node(xnode));
  }

  get(aref: number): Node | null {
    const xnode = this._xnodes.at(aref);
    return xnode == null ? null : new Node(xnode);
  }
}

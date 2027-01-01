import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { include } from "@blazetrails/ruby-compat/include";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

import { XML } from "../namespaces.js";
import { Namespace } from "./namespace.js";

import type { Node } from "../html5/node.js";
import type { Document } from "./document.js";
import * as Searchable from "./searchable.js";
import type { SearchableHost } from "./searchable.js";

export class NodeSet implements Iterable<Node> {
  declare atCss: (...args: unknown[]) => Node | null;
  declare findAll: (block?: (node: Node) => unknown) => Node[];
  declare greaterThan: (selector: string) => NodeSet;
  declare isInclude: (obj: unknown) => boolean;
  declare search: (...args: unknown[]) => NodeSet;
  declare set: NodeSet["attr"];
  declare attribute: NodeSet["attr"];
  declare removeAttribute: NodeSet["removeAttr"];
  declare toAry: NodeSet["toA"];

  static readonly IMPLIED_XPATH_CONTEXTS = [".//", "self::"] as const;

  private _list: Node[] = [];

  /** @perf 1200x — PERMANENT */
  private _pointers: Set<number> | number[] = [];

  constructor(
    public document: unknown,
    list: Node[] = [],
    block?: (nodeSet: NodeSet) => void,
  ) {
    (document as Document).decorate(this);
    for (const x of list) this.push(x);
    if (block) block(this);
  }

  first(): Node | null;
  first(n: number): Node[];
  first(n: number | null = null): Node | null | Node[] {
    if (n == null) return this._list[0] ?? null;

    const list: Node[] = [];
    for (let i = 0; i < Math.min(n, this.length); i++) list.push(this._list[i]);
    return list;
  }

  last(): Node | null {
    return this._list.at(-1) ?? null;
  }

  isEmpty(): boolean {
    return this.length === 0;
  }

  index(node: Node | null = null, block?: (member: Node) => unknown): number | null {
    if (node != null) {
      if (block !== undefined) console.warn("given block not used");
      for (const [j, member] of this._list.entries()) if (member.equals(node)) return j;
    } else if (block !== undefined) {
      for (const [j, member] of this._list.entries()) {
        const r = block(member);
        if (r != null && r !== false) return j;
      }
    }
    return null;
  }

  before(datum: Parameters<Node["before"]>[0]): Node {
    return this.first()!.before(datum);
  }

  after(datum: Parameters<Node["after"]>[0]): Node {
    return this.last()!.after(datum);
  }

  css(...args: unknown[]): NodeSet {
    const self = this as unknown as SearchableHost;
    const [rules, handler, ns] = self.extractParams(args);
    const paths = self.cssRulesToXpath(rules, ns);

    return this._list.reduce(
      (set, node) =>
        set.plus(self.xpathInternal(node as unknown as SearchableHost, paths, handler, ns, null)),
      new NodeSet(this.document),
    );
  }

  xpath(...args: unknown[]): NodeSet {
    const self = this as unknown as SearchableHost;
    const [paths, handler, ns, binds] = self.extractParams(args);

    return this._list.reduce(
      (set, node) =>
        set.plus(
          self.xpathInternal(node as unknown as SearchableHost, paths, handler, ns, binds ?? null),
        ),
      new NodeSet(this.document),
    );
  }

  at(...args: unknown[]): Node | null {
    if (args.length === 1 && typeof args[0] === "number") {
      return this._list.at(args[0]) ?? null;
    }

    return this.search(...args).first();
  }

  filter(expr: string): Node[] {
    return this.findAll((node) => node.isMatches(expr));
  }

  attr(
    key: string | Record<string, unknown>,
    value: unknown = null,
    block?: (node: Node) => unknown,
  ): unknown {
    const isHash = typeof key === "object" && key !== null;
    if (!(isHash || (key != null && ((value != null && value !== false) || block !== undefined)))) {
      return this.first()?.attribute(key) ?? null;
    }

    const hash: Record<string, unknown> = isHash ? key : { [key]: value };

    for (const [k, v] of Object.entries(hash)) {
      this.each((node) => {
        node.set(k, v != null && v !== false ? v : block!(node));
      });
    }

    return this;
  }

  removeAttr(name: string): this {
    this.each((el) => el.delete(name));
    return this;
  }

  /** @missingRailsArgs to_enum — PERMANENT */
  each(block?: (node: Node) => void): this | Enumerator<Node> {
    if (block === undefined) return toEnum(this, "each");

    for (let x = 0; x <= this.length - 1; x++) {
      block(this._list[x]);
    }
    return this;
  }

  innerText(): string {
    return this.map((node) => node.innerText()).join("");
  }

  text(): string {
    return this.innerText();
  }

  innerHtml(...args: unknown[]): string {
    return this.map((j) => j.innerHtml(...args)).join("");
  }

  wrap(nodeOrTags: unknown): this {
    this.map((node) => node.wrap(nodeOrTags));
    return this;
  }

  /** @missingRailsArgs join — PERMANENT */
  toString(): string {
    return this.map((node) => node.toString()).join("");
  }

  /** @missingRailsArgs join — PERMANENT */
  toHtml(
    options: { preserveNewline?: boolean; saveWith?: number; encoding?: string | null } = {},
  ): string {
    if (this.isEmpty()) return "";
    return this.map((node) => node.toHtml(options)).join("");
  }

  /** @missingRailsArgs join — PERMANENT */
  toXhtml(options: { saveWith?: number } = {}): string {
    return this.map((x) => x.toXhtml(options)).join("");
  }

  /** @missingRailsArgs join — PERMANENT */
  toXml(options: { saveWith?: number; encoding?: string | null } = {}): string {
    return this.map((x) => x.toXml(options)).join("");
  }

  get size(): number {
    return this.length;
  }

  pop(): Node | null {
    if (this.length === 0) return null;

    return this.delete(this.last()!);
  }

  shift(): Node | null {
    if (this.length === 0) return null;

    return this.delete(this.first()!);
  }

  equals(other: unknown): boolean {
    if (!(other instanceof NodeSet)) return false;
    if (this.length !== other.length) return false;

    for (const [i, node] of this._list.entries()) {
      if (!rbEqual(node, other._list[i])) return false;
    }
    return true;
  }

  get children(): NodeSet {
    const nodeSet = new NodeSet(this.document);
    this.each((node) => {
      node.children.each((n) => nodeSet.push(n));
    });
    return nodeSet;
  }

  reverse(): NodeSet {
    const nodeSet = new NodeSet(this.document);
    for (let x = this.length - 1; x >= 0; x--) {
      nodeSet.push(this._list[x]);
    }
    return nodeSet;
  }

  inspect(): string {
    return `[${this.map((node) => node.inspect()).join(", ")}]`;
  }

  plus(nodeSet: NodeSet): NodeSet {
    const list = [...this._list];
    for (const n2 of nodeSet) {
      const skip = this._list.some((n1) =>
        n1 instanceof Namespace && n2 instanceof Namespace
          ? n1._node.owner === n2._node.owner && n1.prefix === n2.prefix
          : n1.pointerId === n2.pointerId,
      );
      if (!skip) list.push(n2);
    }
    return nokoXmlNodeSetWrap(list, this.document);
  }

  deconstruct(): Node[] {
    return this.toA();
  }

  push(node: Node): this {
    checkNodeSetNodeType(node);

    if (node instanceof Namespace) {
      if (
        !this._list.some(
          (n1) =>
            n1 instanceof Namespace &&
            n1._node.owner === node._node.owner &&
            n1.prefix === node.prefix,
        )
      )
        this._list.push(node);
      return this;
    }

    const cNode = node.pointerId;
    const pointers = this._pointerSet();
    if (!pointers.has(cNode)) {
      pointers.add(cNode);
      this._list.push(node);
    }
    return this;
  }

  /** @perf 1.2x — PERMANENT */
  private _pointerSet(): Set<number> {
    if (Array.isArray(this._pointers)) this._pointers = new Set(this._pointers);
    return this._pointers;
  }

  delete(node: Node): Node | null {
    checkNodeSetNodeType(node);

    const pointers = this._pointerSet();
    if (!(node instanceof Namespace) && !pointers.has(node.pointerId)) return null;
    const i = this._list.findIndex((n1) =>
      n1 instanceof Namespace && node instanceof Namespace
        ? n1._node.owner === node._node.owner && n1.prefix === node.prefix
        : n1.pointerId === node.pointerId,
    );
    if (i === -1) return null;
    this._list.splice(i, 1);
    if (!(node instanceof Namespace)) pointers.delete(node.pointerId);
    return node;
  }

  unlink(): this {
    for (const node of this._list) node.unlink();
    return this;
  }

  remove(): this {
    return this.unlink();
  }

  get length(): number {
    return this._list.length;
  }

  map<T>(fn: (node: Node) => T): T[] {
    return this._list.map(fn);
  }

  /** @noRailsEquivalent PERMANENT */
  [Symbol.iterator](): Iterator<Node> {
    return this._list[Symbol.iterator]();
  }

  toA(): Node[] {
    return [...this._list];
  }
}

/** @internal */
function checkNodeSetNodeType(node: unknown): void {
  if (!(node instanceof XML.Node || node instanceof Namespace)) {
    throw new ArgumentError("node must be a Nokogiri::XML::Node or Nokogiri::XML::Namespace");
  }
}

/**
 * @internal
 * @perf 2.7x — PERMANENT
 */
export function nokoXmlNodeSetWrap(cNodeSet: Node[], document: unknown): NodeSet {
  const rbNodeSet = Object.create(NodeSet.prototype) as NodeSet;
  rbNodeSet["_list"] = cNodeSet;
  const pointers: number[] = (rbNodeSet["_pointers"] = []);
  for (const node of cNodeSet) if (!(node instanceof Namespace)) pointers.push(node.pointerId);
  rbNodeSet.document = document;
  if (document != null) (document as Document).decorate(rbNodeSet);

  return rbNodeSet;
}

NodeSet.prototype.set = NodeSet.prototype.attr;
NodeSet.prototype.attribute = NodeSet.prototype.attr;
NodeSet.prototype.removeAttribute = NodeSet.prototype.removeAttr;
NodeSet.prototype.toAry = NodeSet.prototype.toA;

include(NodeSet, Enumerable);
include(NodeSet, Searchable);
XML.NodeSet = NodeSet;

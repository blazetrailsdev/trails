import { b } from "@blazetrails/ruby-compat/string/b";
import { defaultTreeAdapter } from "parse5";

import { XML, Nokogiri } from "../namespaces.js";

import { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode } from "./node.js";
import { NodeSet } from "./node-set.js";
import { isParse5Node } from "./node/parse5.js";
import * as Searchable from "./searchable.js";
import type { SearchableHost } from "./searchable.js";
import { ParseOptions } from "./parse-options.js";
import type { SyntaxError } from "./syntax-error.js";

export class DocumentFragment extends Node {
  parseOptions: ParseOptions | undefined;

  static parse(
    tags: string | Uint8Array | null,
    options: ParseOptions | number | { options?: ParseOptions | number } = ParseOptions.DEFAULT_XML,
    block?: (options: ParseOptions) => void,
  ): DocumentFragment {
    if (typeof options === "number" || options instanceof ParseOptions) options = { options };
    return new this(new Document(), tags, options, undefined, block);
  }

  /**
   * @missingRailsCall namespace_declarations — PERMANENT
   * @missingRailsCall children — PERMANENT
   */
  constructor(
    document: Document | Node,
    tags: string | Uint8Array | null = null,
    context: Node | null | { context?: Node | null; options?: ParseOptions | number } = null,
    options: ParseOptions | number = ParseOptions.DEFAULT_XML,
    block?: (options: ParseOptions) => void,
  ) {
    super(
      isParse5Node(document._node)
        ? defaultTreeAdapter.createDocumentFragment()
        : nativeNew(document),
      document,
    );
    (this.document as Document).decorate(this);
    if (context !== null && !(context instanceof Node)) {
      ({ context = null, options = options } = context);
    }
    if (tags == null) return;

    if (typeof options === "number") options = new ParseOptions(options);
    this.parseOptions = options;
    if (block !== undefined) block(options);

    let children;
    if (context !== null) {
      children = context.parse(tags, options);
    } else {
      const root =
        tags instanceof Uint8Array
          ? Uint8Array.from([...b("<root>"), ...tags, ...b("</root>")])
          : `<root>${tags}</root>`;
      const wrapperDoc = Document.parse(root, null, null, options);
      this.errors = wrapperDoc.errors;
      children = wrapperDoc.xpath("/root/node()");
    }
    children.each((child) => {
      child.parent = this;
    });
  }

  override dup(): this {
    const newDocument = (this.document as Document).dup();
    const newFragment = new (this.constructor as new (document: Document) => this)(newDocument);
    this.children.each((child) => {
      child.dup(1, newDocument).parent = newFragment;
    });
    return newFragment;
  }

  get name(): string {
    return "#document-fragment";
  }

  set name(newName: string) {
    super.name = newName;
  }

  toString(): string {
    return this.children.toString();
  }

  toHtml(options: { saveWith?: number; encoding?: string | null } = {}): string {
    return this.children.toHtml(options);
  }

  toXhtml(options: { saveWith?: number } = {}): string {
    return this.children.toXhtml(options);
  }

  toXml(options: { saveWith?: number; encoding?: string | null } = {}): string {
    return this.children.toXml(options);
  }

  css(...args: unknown[]): NodeSet {
    if (this.children.length > 0) {
      return this.children.css(...args);
    } else {
      return new NodeSet(this.document);
    }
  }

  search(...rules: unknown[]): NodeSet {
    const [paths, handler, ns, binds] = (this as unknown as SearchableHost).extractParams(rules);

    return paths.reduce<NodeSet>(
      (set, rule) =>
        set.plus(
          Searchable.LOOKS_LIKE_XPATH.test(String(rule))
            ? this.xpath(...[rule, ns, handler, binds].filter((x) => x != null))
            : this.children.css(...[rule, ns, handler].filter((x) => x != null)),
        ),
      new NodeSet(this.document),
    );
  }

  get errors(): SyntaxError[] {
    return (this.document as Document).errors;
  }

  set errors(things: SyntaxError[]) {
    (this.document as Document).errors = things;
  }

  serialize(): string {
    return this.toString();
  }

  fragment(data: string): DocumentFragment {
    return (this.document as Document).fragment(data);
  }

  deconstruct(): Node[] {
    return this.children.toA();
  }

  /** @internal */
  protected namespaceDeclarations(ctx: Node): string {
    return ctx.namespaceScopes
      .map((namespace) => {
        const prefix = namespace.prefix == null ? "" : `:${namespace.prefix}`;
        return `xmlns${prefix}="${namespace.href}"`;
      })
      .join(" ");
  }
}

/** @internal */
function nativeNew(rbDoc: Document | Node): Node["_node"] {
  const libxml = Nokogiri.LibXml2!;
  const cDoc = libxml.XmlTreeCommonStruct.doc(rbDoc.pointerId);
  const cNode = libxml.xmlNewDocFragment(cDoc);
  nokoXmlDocumentPinNode(cNode);
  return libxml.createNode(cNode);
}

XML.DocumentFragment = DocumentFragment;

import { Nokogiri } from "@blazetrails/nokogiri";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import type { XmlDocument } from "libxml2-wasm";
import type { Attr } from "./attr.js";
import { Node, libxml2Globals } from "./node.js";
import { Parser, type ParserOptions } from "./parser.js";
import type { IO } from "./parser/context.js";
import { Context as XPathContext } from "./xpath/context.js";
import type { Object as XPathObject } from "./xpath/object.js";

/** @noRailsEquivalent PERMANENT */
export const registry: WeakMap<XmlDocument, Document> = new WeakMap();

export class Document {
  private readonly _xdoc: XmlDocument;

  constructor(xdoc: XmlDocument) {
    this._xdoc = xdoc;
    registry.set(xdoc, this);
  }

  static document(value: Document | null): Document {
    return Parser.document(value).parse();
  }

  static async file(
    path: string | null,
    { encoding = null, options = null }: Omit<ParserOptions, "baseUri"> = {},
  ): Promise<Document> {
    return (await Parser.file(path, { encoding, options })).parse();
  }

  static io(
    io: IO,
    { baseUri = null, encoding = null, options = null }: ParserOptions = {},
  ): Document {
    return Parser.io(io, { baseUri, encoding, options }).parse();
  }

  static string(
    value: string | null,
    { baseUri = null, encoding = null, options = null }: ParserOptions = {},
  ): Document {
    return Parser.string(value, { baseUri, encoding, options }).parse();
  }

  /** @noRailsEquivalent PERMANENT */
  dispose(): void {
    this._xdoc.dispose();
  }

  /** @noRailsEquivalent PERMANENT */
  [Symbol.dispose](): void {
    this.dispose();
  }

  get nodeType(): number {
    const xdoc = this._xdoc as XmlDocument & { _ptr: number };
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.type(xdoc._ptr);
  }

  get root(): Node | null {
    const xroot = this._xdoc.root;
    return xroot == null ? null : new Node(xroot);
  }

  toString(options: { indent?: boolean } | null = null): string {
    let indent = true;

    if (options != null) {
      if (options.indent === false) indent = false;
    }

    return this._xdoc.toString({ format: indent, noEmptyTags: libxml2Globals.xmlSaveNoEmptyTags });
  }

  context(nslist: string | unknown[] | Record<string, string> | null = null): XPathContext {
    const context = new XPathContext(this);
    context.node = this.root!;
    context.registerNamespacesFromNode(this.root);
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

  /** @missingRailsRaise UnknownType — PERMANENT */
  nodeTypeName(): string {
    switch (this.nodeType) {
      case Node.DOCUMENT_NODE:
        return "document_xml";
      case Node.DOCB_DOCUMENT_NODE:
        return "document_docbook";
      case Node.HTML_DOCUMENT_NODE:
        return "document_html";
      default:
        throw new NameError("uninitialized constant LibXML::XML::Document::UnknownType");
    }
  }

  isDocument(): boolean {
    return this.nodeType === Node.DOCUMENT_NODE;
  }

  isDocbookDoc(): boolean {
    return this.nodeType === Node.DOCB_DOCUMENT_NODE;
  }

  isHtmlDoc(): boolean {
    return this.nodeType === Node.HTML_DOCUMENT_NODE;
  }
}

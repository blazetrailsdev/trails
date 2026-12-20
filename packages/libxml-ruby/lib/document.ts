import { Nokogiri } from "@blazetrails/nokogiri";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import type { XmlDocument } from "libxml2-wasm";
import { Node } from "./node.js";
import { Parser, type ParserOptions } from "./parser.js";
import type { IO } from "./parser/context.js";

export class Document {
  private readonly _xdoc: XmlDocument;

  constructor(xdoc: XmlDocument) {
    this._xdoc = xdoc;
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
    const xdoc = this._xdoc as unknown as { _ptr: number };
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.type(xdoc._ptr);
  }

  get root(): Node | null {
    const xroot = this._xdoc.root;
    return xroot == null ? null : new Node(xroot);
  }

  toString(): string {
    return this._xdoc.toString({ format: true });
  }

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

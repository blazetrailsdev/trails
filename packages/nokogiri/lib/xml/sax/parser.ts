import type { XmlDocument as LibXmlDocument, XmlTreeNode } from "libxml2-wasm";
import { include } from "@blazetrails/ruby-compat/include";
import { ClassResolver } from "../../class-resolver.js";
import { Document } from "./document.js";
import { SAX, Nokogiri } from "../../namespaces.js";
import { type Readable, readSource } from "../../readable.js";

export class Parser {
  constructor(private readonly handler: Document) {}

  parse(data: string | Readable): null {
    let doc: LibXmlDocument;
    try {
      const { XmlDocument } = Nokogiri.LibXml2!;
      const xml = readSource(data);
      doc = typeof xml === "string" ? XmlDocument.fromString(xml) : XmlDocument.fromBuffer(xml);
    } catch (e) {
      if (e instanceof Nokogiri.LibXml2!.XmlParseError) {
        for (const detail of e.details) {
          this.handler.error(detail.message);
        }
        return null;
      }
      throw e;
    }
    try {
      this.handler.startDocument();
      this._walk(doc.root);
      this.handler.endDocument();
    } finally {
      doc.dispose();
    }
    return null;
  }

  private _walk(node: XmlTreeNode): void {
    if (node instanceof Nokogiri.LibXml2!.XmlElement) {
      const attrs: [string, string][] = node.attrs.map(
        (a) => [a.name, a.value] as [string, string],
      );
      this.handler.startElement(node.name, attrs);
      let child = node.firstChild;
      while (child !== null) {
        this._walk(child);
        child = child.next;
      }
      this.handler.endElement(node.name);
    } else if (node instanceof Nokogiri.LibXml2!.XmlCData) {
      this.handler.cdataBlock(node.content ?? "");
    } else if (node instanceof Nokogiri.LibXml2!.XmlText) {
      this.handler.characters(node.content ?? "");
    }
  }
}

include(Parser, ClassResolver);
SAX.Parser = Parser;

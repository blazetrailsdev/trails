import { Document } from "../../lib/xml/sax/document.js";

type StartElement = Parameters<Document["startElement"]>;
type EndElement = Parameters<Document["endElement"]>;
type StartElementNamespace = Parameters<Document["startElementNamespace"]>;
type EndElementNamespace = Parameters<Document["endElementNamespace"]>;

export class Doc extends Document {
  startElements: StartElement[] | null = null;
  startDocumentCalled = false;
  endElements: EndElement[] | null = null;
  endDocumentCalled = false;
  data: string[] | null = null;
  comments: string[] | null = null;
  cdataBlocks: string[] | null = null;
  startElementsNamespace: StartElementNamespace[] | null = null;
  errors: string[] = [];
  warnings: string[] | null = null;
  endElementsNamespace: EndElementNamespace[] | null = null;
  xmldecls: string[] | null = null;
  processingInstructions: [string, string | null][] | null = null;
  references: [string, string | null][] | null = null;

  override xmldecl(
    version: string | null,
    encoding: string | null,
    standalone: string | null,
  ): void {
    this.xmldecls = [version, encoding, standalone].filter((x) => x != null);
    super.xmldecl(version, encoding, standalone);
  }

  override startDocument(): void {
    this.startDocumentCalled = true;
    super.startDocument();
  }

  override endDocument(): void {
    this.endDocumentCalled = true;
    super.endDocument();
  }

  override error(error: string): void {
    this.errors.push(error);
    super.error(error);
  }

  override warning(warning: string): void {
    (this.warnings ??= []).push(warning);
    super.warning(warning);
  }

  override startElement(...args: StartElement): void {
    (this.startElements ??= []).push(args);
    super.startElement(...args);
  }

  override startElementNamespace(...args: StartElementNamespace): void {
    (this.startElementsNamespace ??= []).push(args);
    super.startElementNamespace(...args);
  }

  override endElement(...args: EndElement): void {
    (this.endElements ??= []).push(args);
    super.endElement(...args);
  }

  override endElementNamespace(...args: EndElementNamespace): void {
    (this.endElementsNamespace ??= []).push(args);
    super.endElementNamespace(...args);
  }

  override characters(string: string): void {
    (this.data ??= []).push(string);
    super.characters(string);
  }

  override comment(string: string): void {
    (this.comments ??= []).push(string);
    super.comment(string);
  }

  override cdataBlock(string: string): void {
    (this.cdataBlocks ??= []).push(string);
    super.cdataBlock(string);
  }

  override processingInstruction(name: string, content: string | null): void {
    (this.processingInstructions ??= []).push([name, content]);
    super.processingInstruction(name, content);
  }

  override reference(name: string, content: string | null): void {
    (this.references ??= []).push([name, content]);
    super.reference(name, content);
  }
}

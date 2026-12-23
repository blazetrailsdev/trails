import { Document } from "../../lib/xml/sax/document.js";

export class Doc extends Document {
  startElements: [string, ReadonlyArray<[string, string | null]>][] = [];
  startDocumentCalled = false;
  endDocumentCalled = false;
  data: string[] = [];
  comments: string[] = [];
  errors: string[] = [];
  warnings: string[] = [];
  xmldecls: (string | null)[] = [];
  processingInstructions: [string, string | null][] = [];
  references: [string, string | null][] = [];

  override xmldecl(...args: [string | null, string | null, string | null]): void {
    this.xmldecls = args.filter((x) => x != null);
  }

  override startDocument(): void {
    this.startDocumentCalled = true;
  }

  override endDocument(): void {
    this.endDocumentCalled = true;
  }

  override startElement(name: string, attrs: ReadonlyArray<[string, string | null]> = []): void {
    this.startElements.push([name, attrs]);
  }

  override characters(string: string): void {
    this.data.push(string);
  }

  override comment(string: string): void {
    this.comments.push(string);
  }

  override error(string: string): void {
    this.errors.push(string);
  }

  override warning(string: string): void {
    this.warnings.push(string);
  }

  override processingInstruction(name: string, content: string | null): void {
    this.processingInstructions.push([name, content]);
  }

  override reference(name: string, content: string | null): void {
    this.references.push([name, content]);
  }
}

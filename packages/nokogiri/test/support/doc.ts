import { Document } from "../../lib/xml/sax/document.js";

export class Doc extends Document {
  startDocumentCalled = false;
  endDocumentCalled = false;
  data: string[] = [];
  startElements: [string, ReadonlyArray<[string, string | null]>][] = [];
  comments: string[] = [];

  override startDocument(): void {
    this.startDocumentCalled = true;
  }

  override endDocument(): void {
    this.endDocumentCalled = true;
  }

  override startElement(name: string, attrs: ReadonlyArray<[string, string | null]> = []): void {
    this.startElements.push([name, attrs]);
  }

  override comment(string: string): void {
    this.comments.push(string);
  }

  override characters(string: string): void {
    this.data.push(string);
  }
}

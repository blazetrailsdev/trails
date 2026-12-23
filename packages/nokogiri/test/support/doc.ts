import { Document } from "../../lib/xml/sax/document.js";

export class Doc extends Document {
  startDocumentCalled = false;
  endDocumentCalled = false;
  data: string[] = [];

  override startDocument(): void {
    this.startDocumentCalled = true;
  }

  override endDocument(): void {
    this.endDocumentCalled = true;
  }

  override characters(string: string): void {
    this.data.push(string);
  }
}

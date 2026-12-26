import { HTML4 } from "../namespaces.js";
import { Builder as XmlBuilder } from "../xml/builder.js";

export class Builder extends XmlBuilder {
  toHtml(): string {
    return this.doc.toHtml();
  }
}

HTML4.Builder = Builder;

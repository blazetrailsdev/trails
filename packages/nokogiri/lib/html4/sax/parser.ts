import { HTML4, Nokogiri } from "../../namespaces.js";
import { nokoXmlSaxParserCallback, Parser as XmlSaxParser } from "../../xml/sax/parser.js";

let cStartDocument: number | null = null;

export class Parser extends XmlSaxParser {
  /** @internal */
  protected override initializeNative(): void {
    const libxml = Nokogiri.LibXml2!;

    super.initializeNative();

    cStartDocument ??= nokoXmlSaxParserCallback("vi", (doc, ctxt) => {
      libxml.xmlSAX2StartDocument(ctxt);

      doc.startDocument();
    });
    libxml.XmlSAXHandlerStruct.set(this._handler, "startDocument", cStartDocument);
  }
}

HTML4.SAX.Parser = Parser;

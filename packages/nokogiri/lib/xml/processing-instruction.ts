import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";

export class ProcessingInstruction extends Node {
  constructor(
    document: Document,
    name: string,
    content: string,
    block?: (node: ProcessingInstruction) => void,
  ) {
    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(document);

    const node = libxml.xmlNewDocPI(
      document.pointerId,
      stringValueCStr(name),
      stringValueCStr(content),
    );

    nokoXmlDocumentPinNode(node);

    super(libxml.createNode(node), document);
    document.decorate(this);

    if (block) block(this);
  }
}

XML.ProcessingInstruction = ProcessingInstruction;

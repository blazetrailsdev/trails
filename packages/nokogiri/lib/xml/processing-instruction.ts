import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";
import { isParse5Node, newDocPI } from "./node/parse5.js";

export class ProcessingInstruction extends Node {
  /** @inventedArm isParse5Node — CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
  constructor(
    document: Document,
    name: string,
    content: string,
    block?: (node: ProcessingInstruction) => void,
  ) {
    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(document);
    if (isParse5Node(document._node)) newDocPI();

    const node = libxml.xmlNewDocPI(
      document.pointerId,
      stringValueCStr(name),
      stringValueCStr(content),
    );

    nokoXmlDocumentPinNode(node, document);

    super(libxml.createNode(node), document);
    document.decorate(this);

    if (block) block(this);
  }
}

XML.ProcessingInstruction = ProcessingInstruction;

import { Nokogiri, XML } from "../namespaces.js";
import { type Document, nokoXmlDocumentUnwrap } from "./document.js";
import { Node, nokoXmlDocumentPinNode } from "./node.js";
import { NodeSet } from "./node-set.js";

export class EntityReference extends Node {
  constructor(document: Document, name: string) {
    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(document);

    const node = libxml.xmlNewReference(document.pointerId, name);

    nokoXmlDocumentPinNode(node, document);

    super(libxml.createNode(node), document);
    document.decorate(this);
  }

  override get children(): NodeSet {
    return new NodeSet(this.document);
  }

  override inspectAttributes(): string[] {
    return ["name"];
  }
}

XML.EntityReference = EntityReference;

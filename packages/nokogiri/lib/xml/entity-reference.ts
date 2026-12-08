import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";
import { NodeSet } from "./node-set.js";

export class EntityReference extends Node {
  constructor(document: Document, name: string, block?: (node: EntityReference) => void) {
    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(document);

    const node = libxml.xmlNewReference(document.pointerId, stringValueCStr(name));

    nokoXmlDocumentPinNode(node, document);

    super(libxml.createNode(node), document);
    document.decorate(this);

    if (block) block(this);
  }

  override get children(): NodeSet {
    return new NodeSet(this.document);
  }

  override inspectAttributes(): string[] {
    return ["name"];
  }
}

XML.EntityReference = EntityReference;

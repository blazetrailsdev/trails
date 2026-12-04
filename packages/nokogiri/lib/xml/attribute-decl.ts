import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { Nokogiri, XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class AttributeDecl extends XmlNode {
  get default(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (libxml.XmlNodeStruct.nsDef(node)) return libxml.XmlNsStruct.href(node + 40);
    return null;
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

rbModUndefMethod(
  AttributeDecl,
  "attributeNodes",
  "attributes",
  "content",
  "namespace",
  "namespaceDefinitions",
);

XML.AttributeDecl = AttributeDecl;

import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { Nokogiri, XML } from "../namespaces.js";
import { Node } from "./node.js";

export class AttributeDecl extends Node {
  get default(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    const defaultValue = libxml.XmlAttributeStruct.defaultValue(node);
    if (defaultValue != null) return defaultValue;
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

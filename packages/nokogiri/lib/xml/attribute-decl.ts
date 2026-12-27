import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { Nokogiri, XML } from "../namespaces.js";
import { Node } from "./node.js";

export class AttributeDecl extends Node {
  get attributeType(): number {
    const node = this.pointerId;
    return Nokogiri.LibXml2!.XmlAttributeStruct.atype(node);
  }

  get default(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (libxml.XmlAttributeStruct.defaultValue(node)) {
      return libxml.UTF8ToString(libxml.XmlAttributeStruct.defaultValue(node));
    }
    return null;
  }

  get enumeration(): string[] {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    const list: string[] = [];
    let enm = libxml.XmlAttributeStruct.tree(node);

    while (enm) {
      list.push(libxml.UTF8ToString(libxml.XmlEnumerationStruct.name(enm)));
      enm = libxml.XmlEnumerationStruct.next(enm);
    }

    return list;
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
  "line",
  "line=",
);

XML.AttributeDecl = AttributeDecl;

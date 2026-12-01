import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class AttributeDecl extends XmlNode {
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

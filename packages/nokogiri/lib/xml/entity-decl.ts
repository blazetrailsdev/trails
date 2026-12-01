import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class EntityDecl extends XmlNode {
  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

rbModUndefMethod(EntityDecl, "attributeNodes", "attributes", "namespace", "namespaceDefinitions");

XML.EntityDecl = EntityDecl;

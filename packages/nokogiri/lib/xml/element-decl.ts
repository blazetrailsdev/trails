import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class ElementDecl extends XmlNode {
  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

rbModUndefMethod(ElementDecl, "namespace", "namespaceDefinitions");

XML.ElementDecl = ElementDecl;

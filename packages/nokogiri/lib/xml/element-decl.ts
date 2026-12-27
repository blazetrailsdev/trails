import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { XML } from "../namespaces.js";
import { Node } from "./node.js";

export class ElementDecl extends Node {
  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

rbModUndefMethod(ElementDecl, "namespace", "namespaceDefinitions", "line", "line=");

XML.ElementDecl = ElementDecl;

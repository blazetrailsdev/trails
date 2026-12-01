import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class EntityDecl extends XmlNode {
  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

XML.EntityDecl = EntityDecl;

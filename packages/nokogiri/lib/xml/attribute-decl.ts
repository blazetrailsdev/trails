import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class AttributeDecl extends XmlNode {
  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

XML.AttributeDecl = AttributeDecl;

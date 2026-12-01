import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";
import { NodeSet } from "./node-set.js";

export class EntityReference extends XmlNode {
  override get children(): NodeSet {
    return new NodeSet(this.document);
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["name"];
  }
}

XML.EntityReference = EntityReference;

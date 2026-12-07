import { XML } from "../namespaces.js";
import { Node } from "./node.js";
import { NodeSet } from "./node-set.js";

export class EntityReference extends Node {
  override get children(): NodeSet {
    return new NodeSet(this.document);
  }

  override inspectAttributes(): string[] {
    return ["name"];
  }
}

XML.EntityReference = EntityReference;

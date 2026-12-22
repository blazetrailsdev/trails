import { XML } from "../namespaces.js";
import type { Node } from "./node.js";
import { Text } from "./text.js";

export class CDATA extends Text {
  /** @noRailsEquivalent CONVERGEABLE nokogiri-xml-comment-and-cdata-native-new */
  constructor(node: Node["_node"], document: unknown = null) {
    super(node, document);
  }

  override get name(): string {
    return "#cdata-section";
  }
}

XML.CDATA = CDATA;

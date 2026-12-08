import type { XmlNode as LibXmlNode } from "libxml2-wasm";
import { XML } from "../namespaces.js";
import { Text } from "./text.js";

export class CDATA extends Text {
  /** @noRailsEquivalent CONVERGEABLE nokogiri-xml-comment-and-cdata-native-new */
  constructor(node: LibXmlNode, document: unknown = null) {
    super(node, document);
  }

  override get name(): string {
    return "#cdata-section";
  }
}

XML.CDATA = CDATA;

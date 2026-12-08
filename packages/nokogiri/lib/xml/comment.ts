import type { XmlNode as LibXmlNode } from "libxml2-wasm";
import { XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";

/** @noRailsEquivalent PERMANENT */
export class Comment extends CharacterData {
  /** @noRailsEquivalent CONVERGEABLE nokogiri-xml-comment-and-cdata-native-new */
  constructor(node: LibXmlNode, document: unknown = null) {
    super(node, document);
  }
}

XML.Comment = Comment;

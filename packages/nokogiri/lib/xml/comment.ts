import { constSet } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";
import type { Node } from "./node.js";

/** @noRailsEquivalent PERMANENT */
export class Comment extends CharacterData {
  /** @noRailsEquivalent CONVERGEABLE nokogiri-xml-comment-and-cdata-native-new */
  constructor(node: Node["_node"], document: unknown = null) {
    super(node, document);
  }
}

constSet(XML, "Comment", Comment);

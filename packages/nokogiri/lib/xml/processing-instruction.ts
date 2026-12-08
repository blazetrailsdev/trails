import type { XmlNode as LibXmlNode } from "libxml2-wasm";
import { XML } from "../namespaces.js";
import { Node } from "./node.js";

export class ProcessingInstruction extends Node {
  constructor(node: LibXmlNode, document: unknown = null) {
    super(node, document);
  }
}

XML.ProcessingInstruction = ProcessingInstruction;

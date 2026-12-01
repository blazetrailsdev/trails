import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class DTD extends XmlNode {
  isHtmlDtd(): boolean {
    return this.name.toLowerCase() === "html";
  }
}

XML.DTD = DTD;

import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class DTD extends XmlNode {
  override keys(): string[] {
    return Object.keys(this.attributes);
  }

  override each(block: (pair: [string, never]) => void): void {
    for (const [key, value] of Object.entries(this.attributes)) {
      block([key, value as never]);
    }
  }

  isHtmlDtd(): boolean {
    return casecmp(this.name, "html") === 0;
  }
}

rbModUndefMethod(DTD, "attributeNodes", "values", "content", "namespace", "namespaceDefinitions");

XML.DTD = DTD;

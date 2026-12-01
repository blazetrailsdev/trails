import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";

export class DTD extends XmlNode {
  isHtmlDtd(): boolean {
    return casecmp(this.name, "html") === 0;
  }
}

rbModUndefMethod(DTD, "attributeNodes", "values", "content", "namespace", "namespaceDefinitions");

XML.DTD = DTD;

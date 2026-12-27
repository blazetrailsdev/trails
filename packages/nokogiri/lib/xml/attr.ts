import type { XmlAttribute as LibXmlAttribute } from "libxml2-wasm";
import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode } from "./node.js";

export class Attr extends Node {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare readonly _node: LibXmlAttribute;

  get name(): string {
    return this._node.name;
  }

  set name(newName: string) {
    super.name = newName;
  }

  get nodeName(): string {
    return this._node.name;
  }

  get content(): string {
    return this._node.value;
  }

  set content(value: string | null) {
    this.value = value;
  }

  get value(): string {
    return this.content;
  }

  set value(content: string | null) {
    const libxml = Nokogiri.LibXml2!;
    const attr = this.pointerId;

    let cur = libxml.XmlTreeCommonStruct.children(attr);
    while (cur) {
      const next = libxml.XmlTreeCommonStruct.next(cur);
      if ((this.document as Document)["_nodeCache"].has(cur)) {
        libxml.xmlUnlinkNode(cur);
        nokoXmlDocumentPinNode(cur);
      }
      cur = next;
    }

    if (content == null) {
      libxml.xmlNodeSetContent(attr, null);
    } else {
      const value = libxml.xmlEncodeEntitiesReentrant(
        libxml.XmlTreeCommonStruct.doc(attr),
        stringValueCStr(content),
      );

      if (value.length === 0) {
        libxml.xmlNodeSetContent(attr, null);

        libxml.xmlAddChild(attr, libxml.xmlNewDocText(libxml.XmlTreeCommonStruct.doc(attr), value));
      } else {
        libxml.xmlNodeSetContent(attr, value);
      }
    }
  }

  override toString(): string {
    return this.content;
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["name", "namespace", "value"];
  }
}

rbModUndefMethod(Attr, "line=");

XML.Attr = Attr;

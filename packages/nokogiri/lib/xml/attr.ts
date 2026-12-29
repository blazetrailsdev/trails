import type { XmlAttribute as LibXmlAttribute } from "libxml2-wasm";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";

export class Attr extends Node {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare readonly _node: LibXmlAttribute;

  constructor(document: Document, name: string, block?: (node: Attr) => void) {
    if (!((document as unknown) instanceof XML.Document)) {
      throw new ArgumentError("parameter must be a Nokogiri::XML::Document");
    }

    nokoXmlDocumentUnwrap(document);

    const libxml = Nokogiri.LibXml2!;
    const node = libxml.xmlNewDocProp(document.pointerId, stringValueCStr(name), null);

    nokoXmlDocumentPinNode(node);

    super(libxml.createNode(node), document);
    document.decorate(this);

    if (block) block(this);
  }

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
      if ((this.document as Document).nodeCache.has(cur)) {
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

        const children = libxml.xmlNewDocText(libxml.XmlTreeCommonStruct.doc(attr), value);
        libxml.XmlTreeCommonStruct.setChildren(attr, children);
        libxml.XmlTreeCommonStruct.setLast(attr, children);
        libxml.XmlTreeCommonStruct.setParent(children, attr);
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

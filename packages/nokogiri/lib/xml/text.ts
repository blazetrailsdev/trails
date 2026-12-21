import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbBuiltinClassName, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri, XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";
import { isParse5Node, newDocText } from "./node/parse5.js";

export class Text extends CharacterData {
  constructor(
    string: string | Node["_node"],
    document: unknown = null,
    block?: (node: Text) => void,
  ) {
    if (string !== null && typeof string === "object") {
      super(string, document);
      return;
    }
    const rbDocument = document;
    if (typeof string !== "string") {
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(string)} (expected String)`);
    }
    if (!(rbDocument instanceof Node)) {
      throw new TypeError(
        `expected second parameter to be a Nokogiri::XML::Document, received ${rbObjClassname(rbDocument)}`,
      );
    }

    if (isParse5Node(rbDocument._node)) {
      super(newDocText(stringValueCStr(string)), rbDocument.document);
      if (block) block(this);
      return;
    }

    const libxml = Nokogiri.LibXml2!;
    let cDocument: number;
    if (!(rbDocument instanceof XML.Document)) {
      warn(
        "Passing a Node as the second parameter to Text.new is deprecated. Please pass a Document instead. This will become an error in Nokogiri v1.17.0.",
        { category: ":deprecated" },
      );
      cDocument = libxml.XmlTreeCommonStruct.doc(rbDocument.pointerId);
    } else {
      nokoXmlDocumentUnwrap(rbDocument);
      cDocument = rbDocument.pointerId;
    }

    const cNode = libxml.xmlNewDocText(cDocument, stringValueCStr(string));
    nokoXmlDocumentPinNode(cNode, rbDocument.document);
    super(libxml.createNode(cNode), rbDocument.document);
    (rbDocument.document as Document).decorate(this);

    if (block) block(this);
  }

  override get content(): string {
    return super.content;
  }

  override set content(string: unknown) {
    this.nativeContent = String(string);
  }
}

XML.Text = Text;

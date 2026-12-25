import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbBuiltinClassName, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";
import { isParse5Node, newCDataBlock } from "./node/parse5.js";
import { Text } from "./text.js";

export class CDATA extends Text {
  /** @inventedArm isParse5Node — CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
  constructor(rbDocument: Document | Node, rbContent: string, block?: (node: CDATA) => void) {
    if (typeof rbContent !== "string") {
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(rbContent)} (expected String)`);
    }
    if (!(rbDocument instanceof Node)) {
      throw new TypeError(
        `expected first parameter to be a Nokogiri::XML::Document, received ${rbObjClassname(rbDocument)}`,
      );
    }

    if (!(rbDocument instanceof XML.Document)) {
      warn(
        "Passing a Node as the first parameter to CDATA.new is deprecated. Please pass a Document instead. This will become an error in Nokogiri v1.17.0.",
        { category: ":deprecated" },
      );
    } else {
      nokoXmlDocumentUnwrap(rbDocument);
    }

    if (isParse5Node(rbDocument._node)) {
      super(newCDataBlock(stringValueCStr(rbContent)), rbDocument.document);
    } else {
      const libxml = Nokogiri.LibXml2!;
      const cDocument = libxml.XmlTreeCommonStruct.doc(rbDocument.pointerId);
      const cNode = libxml.xmlNewCDataBlock(cDocument, stringValueCStr(rbContent));
      nokoXmlDocumentPinNode(cNode, rbDocument.document);
      super(libxml.createNode(cNode), rbDocument.document);
      (rbDocument.document as Document).decorate(this);
    }

    if (block) block(this);
  }

  override get name(): string {
    return "#cdata-section";
  }
}

XML.CDATA = CDATA;

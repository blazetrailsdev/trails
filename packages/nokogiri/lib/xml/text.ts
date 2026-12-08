import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri, XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";

export class Text extends CharacterData {
  constructor(
    string: string | Node["_node"],
    document: unknown = null,
    block?: (node: Text) => void,
  ) {
    if (typeof string !== "string") {
      super(string, document);
      return;
    }
    let rbDocument = document;
    if (!(rbDocument instanceof Node)) {
      throw new TypeError(
        `expected second parameter to be a Nokogiri::XML::Document, received ${rbObjClassname(rbDocument)}`,
      );
    }

    if (!(rbDocument instanceof XML.Document)) {
      warn(
        "Passing a Node as the second parameter to Text.new is deprecated. Please pass a Document instead. This will become an error in Nokogiri v1.17.0.",
        { category: "deprecated" },
      );
      rbDocument = rbDocument.document;
    }

    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(rbDocument as Document);
    const cNode = libxml.xmlNewDocText((rbDocument as Document).pointerId, string);
    nokoXmlDocumentPinNode(cNode, rbDocument);
    super(libxml.createNode(cNode), rbDocument);
    (rbDocument as Document).decorate(this);

    if (rbBlockGivenP(block)) block(this);
  }

  override get content(): string {
    return super.content;
  }

  override set content(string: unknown) {
    this.nativeContent = String(string);
  }
}

XML.Text = Text;

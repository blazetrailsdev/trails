import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbBuiltinClassName } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri, XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";
import type { Document } from "./document.js";
import { Node, nokoXmlDocumentPinNode, nokoXmlDocumentUnwrap } from "./node.js";
import { isParse5Node, newDocComment } from "./node/parse5.js";

/** @noRailsEquivalent PERMANENT */
export class Comment extends CharacterData {
  /** @inventedArm isParse5Node — CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
  constructor(document: Document | Node, content: string, block?: (node: Comment) => void) {
    if (typeof content !== "string") {
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(content)} (expected String)`);
    }
    if (document instanceof Node) {
      document = document.document as Document;
    } else if (!(
      (document as unknown) instanceof XML.Document ||
      (document as unknown) instanceof XML.DocumentFragment
    )) {
      throw new ArgumentError("first argument must be a XML::Document or XML::Node");
    }
    nokoXmlDocumentUnwrap(document as Document);

    if (isParse5Node(document._node)) {
      super(newDocComment(stringValueCStr(content)), document);
    } else {
      const libxml = Nokogiri.LibXml2!;
      const node = libxml.xmlNewDocComment(document.pointerId, stringValueCStr(content));
      nokoXmlDocumentPinNode(node, document);
      super(libxml.createNode(node), document);
      (document as Document).decorate(this);
    }

    if (block) block(this);
  }
}

constSet(XML, "Comment", Comment);

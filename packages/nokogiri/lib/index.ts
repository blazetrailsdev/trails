import { XmlDocument } from "./xml/document.js";
import { XmlNode } from "./xml/node.js";
export { Element } from "./xml/element.js";
export { CharacterData } from "./xml/character-data.js";
export { EntityReference } from "./xml/entity-reference.js";
export { ProcessingInstruction } from "./xml/processing-instruction.js";
export { EntityDecl } from "./xml/entity-decl.js";
export { DTD } from "./xml/dtd.js";
export { AttributeDecl } from "./xml/attribute-decl.js";
export { ElementDecl } from "./xml/element-decl.js";
export { Text } from "./xml/text.js";
export { Comment } from "./xml/comment.js";
export { CDATA } from "./xml/cdata.js";
import "./xml/builder.js";
import "./xml/document-fragment.js";
import { SyntaxError } from "./xml/syntax-error.js";
import { SaxDocument } from "./xml/sax/document.js";
import { SaxParser } from "./xml/sax/parser.js";
import "./xml/xpath-context.js";

export { XML } from "./xml.js";
export const SAX = { Document: SaxDocument, Parser: SaxParser };
export { SaxDocument, SaxParser };
export type { XmlNode, XmlDocument };
export type { AttrNode } from "./xml/node.js";
export type { SyntaxError };
export type { Readable } from "./readable.js";
import { Document as Html5Document } from "./html5/document.js";
import { DocumentFragment as Html5DocumentFragment } from "./html5/document-fragment.js";
import { Node as Html5Node } from "./html5/node.js";
import { NodeSet } from "./xml/node-set.js";
import "./xml/xpath-context.js";
import "./xml/xpath/syntax-error.js";
import { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import { Node as CssNode } from "./css/node.js";
import { Parser as CssParser } from "./css/parser.js";
import { SelectorCache } from "./css/selector-cache.js";
import { Tokenizer as CssTokenizer } from "./css/tokenizer.js";
import { XPathVisitor } from "./css/xpath-visitor.js";
export { SaveOptions } from "./xml/node/save-options.js";
export { usesGumbo, usesLibxml, VersionInfo } from "./version/info.js";
import { parse, xpathFor } from "./css.js";
import "./constants.generated.js";
export const HTML5 = {
  Document: Html5Document,
  DocumentFragment: Html5DocumentFragment,
  Node: Html5Node,
  parse: NokogiriNamespace.HTML5.parse,
  fragment: NokogiriNamespace.HTML5.fragment,
};
export type { Html5Document, Html5DocumentFragment, Html5Node };
export type { NodeSet };
export const CSS = {
  Node: CssNode,
  Parser: CssParser,
  SelectorCache,
  SyntaxError: CssSyntaxError,
  Tokenizer: CssTokenizer,
  XPathVisitor,
  parse,
  xpathFor,
};
export { Nokogiri } from "./namespaces.js";
import { Nokogiri as NokogiriNamespace } from "./namespaces.js";

import type { Attr as XmlAttr } from "./xml/attr.js";
import type { AttributeDecl as XmlAttributeDecl } from "./xml/attribute-decl.js";
import type { Builder as XmlBuilder } from "./xml/builder.js";
import type { CDATA as XmlCDATA } from "./xml/cdata.js";
import type { CharacterData as XmlCharacterData } from "./xml/character-data.js";
import type { Comment as XmlComment } from "./xml/comment.js";
import type { Document as XmlDocument } from "./xml/document.js";
import type { DocumentFragment as XmlDocumentFragment } from "./xml/document-fragment.js";
import type { DTD as XmlDTD } from "./xml/dtd.js";
import type { Element as XmlElement } from "./xml/element.js";
import type { ElementDecl as XmlElementDecl } from "./xml/element-decl.js";
import type { EntityDecl as XmlEntityDecl } from "./xml/entity-decl.js";
import type { EntityReference as XmlEntityReference } from "./xml/entity-reference.js";
import type { Namespace as XmlNamespace } from "./xml/namespace.js";
import type { Node as XmlNode } from "./xml/node.js";
import type { NodeSet as XmlNodeSet } from "./xml/node-set.js";
import type { ParseOptions as XmlParseOptions } from "./xml/parse-options.js";
import type { CharacterData as PPCharacterData } from "./xml/pp/character-data.js";
import type { Node as PPNode } from "./xml/pp/node.js";
import type { ProcessingInstruction as XmlProcessingInstruction } from "./xml/processing-instruction.js";
import type { Document as SaxDocument } from "./xml/sax/document.js";
import type { Parser as SaxParser } from "./xml/sax/parser.js";
import type { ParserContext as SaxParserContext } from "./xml/sax/parser-context.js";
import type { PushParser as SaxPushParser } from "./xml/sax/push-parser.js";
import type { Schema as XmlSchema } from "./xml/schema.js";
import type { SyntaxError as XmlSyntaxError } from "./xml/syntax-error.js";
import type { Text as XmlText } from "./xml/text.js";
import type { XPathContext as XmlXPathContext } from "./xml/xpath-context.js";
import type { SyntaxError as XPathSyntaxError } from "./xml/xpath/syntax-error.js";

function XML(...args: Parameters<typeof XmlDocument.parse>): XmlDocument {
  return XML.Document.parse(...args);
}

export function parse(...args: Parameters<typeof XmlDocument.parse>): XmlDocument {
  return XML.Document.parse(...args);
}

export function fragment(
  ...args: Parameters<typeof XmlDocumentFragment.parse>
): XmlDocumentFragment {
  return XML.DocumentFragment.parse(...args);
}

declare namespace XML {
  let XML_C14N_1_0: 0;
  let XML_C14N_EXCLUSIVE_1_0: 1;
  let XML_C14N_1_1: 2;
  let NodeSet: typeof XmlNodeSet;
  let Node: typeof XmlNode;
  let Element: typeof XmlElement;
  let CharacterData: typeof XmlCharacterData;
  let PP: { name: string; Node: typeof PPNode; CharacterData: typeof PPCharacterData };
  let EntityReference: typeof XmlEntityReference;
  let ProcessingInstruction: typeof XmlProcessingInstruction;
  let EntityDecl: typeof XmlEntityDecl;
  let DTD: typeof XmlDTD;
  let AttributeDecl: typeof XmlAttributeDecl;
  let ElementDecl: typeof XmlElementDecl;
  let Text: typeof XmlText;
  let Comment: typeof XmlComment;
  let CDATA: typeof XmlCDATA;
  let XPathContext: typeof XmlXPathContext;
  let Attr: typeof XmlAttr;
  let Namespace: typeof XmlNamespace;
  let Builder: typeof XmlBuilder;
  let ParseOptions: typeof XmlParseOptions;
  let Document: typeof XmlDocument;
  let DocumentFragment: typeof XmlDocumentFragment;
  let Schema: typeof XmlSchema;
  let SyntaxError: typeof XmlSyntaxError;
  let XPath: { name: string; SyntaxError: typeof XPathSyntaxError };
  let SAX: {
    name: string;
    Document: typeof SaxDocument;
    Parser: typeof SaxParser;
    ParserContext: typeof SaxParserContext;
    PushParser: typeof SaxPushParser;
  };
}

export { XML };

Object.defineProperty(XML, "name", { value: "Nokogiri::XML" });
XML.XML_C14N_1_0 = 0;
XML.XML_C14N_EXCLUSIVE_1_0 = 1;
XML.XML_C14N_1_1 = 2;
XML.parse = parse;
XML.fragment = fragment;

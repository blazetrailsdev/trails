import { TopLevel, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import type { Node } from "./html5/node.js";
import type { Document as Html5Document } from "./html5/document.js";
import type { DocumentFragment as Html5DocumentFragment } from "./html5/document-fragment.js";
import type { NodeSet } from "./xml/node-set.js";
import type { Attr } from "./xml/attr.js";
import type { Namespace } from "./xml/namespace.js";
import type { Builder } from "./xml/builder.js";
import type { XmlNode } from "./xml/node.js";
import type { XmlDocument } from "./xml/document.js";
import type { Element } from "./xml/element.js";
import type { CharacterData } from "./xml/character-data.js";
import type { CharacterData as PPCharacterData } from "./xml/pp/character-data.js";
import type { EntityReference } from "./xml/entity-reference.js";
import type { ProcessingInstruction } from "./xml/processing-instruction.js";
import type { EntityDecl } from "./xml/entity-decl.js";
import type { DTD } from "./xml/dtd.js";
import type { AttributeDecl } from "./xml/attribute-decl.js";
import type { ElementDecl } from "./xml/element-decl.js";
import type { Text } from "./xml/text.js";
import type { Comment } from "./xml/comment.js";
import type { CDATA } from "./xml/cdata.js";
import type { DocumentFragment } from "./xml/document-fragment.js";
import type { ParseOptions } from "./xml/parse-options.js";
import type { XPathContext } from "./xml/xpath-context.js";
import type { SyntaxError as XmlSyntaxError } from "./xml/syntax-error.js";
import type { SaxDocument } from "./xml/sax/document.js";
import type { SaxParser } from "./xml/sax/parser.js";
import type { Node as CssNode } from "./css/node.js";
import type { Parser as CssParser } from "./css/parser.js";
import type { SelectorCache } from "./css/selector-cache.js";
import type { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import type { XPathVisitor } from "./css/xpath-visitor.js";
import type { Tokenizer } from "./css/tokenizer.js";
import type { VersionInfo } from "./version/info.js";

export const XML = {
  name: "Nokogiri::XML",
  fragment(...args: Parameters<typeof DocumentFragment.parse>): DocumentFragment {
    return XML.DocumentFragment.parse(...args);
  },
} as {
  name: string;
  fragment(...args: Parameters<typeof DocumentFragment.parse>): DocumentFragment;
  NodeSet: typeof NodeSet;
  Node: typeof XmlNode;
  Element: typeof Element;
  CharacterData: typeof CharacterData;
  PP: { name: string; CharacterData: typeof PPCharacterData };
  EntityReference: typeof EntityReference;
  ProcessingInstruction: typeof ProcessingInstruction;
  EntityDecl: typeof EntityDecl;
  DTD: typeof DTD;
  AttributeDecl: typeof AttributeDecl;
  ElementDecl: typeof ElementDecl;
  Text: typeof Text;
  Comment: typeof Comment;
  CDATA: typeof CDATA;
  XPathContext: typeof XPathContext;
  Attr: typeof Attr;
  Namespace: typeof Namespace;
  Builder: typeof Builder;
  ParseOptions: typeof ParseOptions;
  Document: typeof XmlDocument;
  DocumentFragment: typeof DocumentFragment;
  SyntaxError: typeof XmlSyntaxError;
};

export const HTML5 = {
  name: "Nokogiri::HTML5",
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document {
    return HTML5.Document.parse(...args);
  },
  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment {
    return HTML5.DocumentFragment.parse(...args);
  },
} as {
  name: string;
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document;
  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment;
  Node: typeof Node;
  DocumentFragment: typeof Html5DocumentFragment;
  Document: typeof Html5Document;
  QuirksMode: { NO_QUIRKS: number; QUIRKS: number; LIMITED_QUIRKS: number };
  readAndEncode(string: unknown, encoding: string | null): string;
};

HTML5.readAndEncode = function readAndEncode(string: unknown, encoding: string | null): string {
  if (rbObjRespondTo(string, "read")) {
    const io = string as { read(options?: { encoding: string }): string };
    return encoding == null ? io.read() : io.read({ encoding });
  } else {
    return rbObjAsString(string);
  }
};

export const XPath = { name: "Nokogiri::XML::XPath" } as { name: string; [name: string]: unknown };
constSet(XML, "XPath", XPath);

export const SAX = { name: "Nokogiri::XML::SAX" } as {
  name: string;
  Document: typeof SaxDocument;
  Parser: typeof SaxParser;
};
constSet(XML, "SAX", SAX);

export const CSS = { name: "Nokogiri::CSS" } as {
  name: string;
  Node: typeof CssNode;
  Parser: typeof CssParser;
  SelectorCache: typeof SelectorCache;
  SyntaxError: typeof CssSyntaxError;
  XPathVisitor: typeof XPathVisitor;
  Tokenizer: typeof Tokenizer;
};

export type LibXml2 = typeof import("libxml2-wasm") & {
  XmlDocument: { getInstance(ptr: number): import("libxml2-wasm").XmlDocument };
} & Pick<
    typeof import("libxml2-wasm/lib/libxml2.mjs"),
    | "xmlAddChild"
    | "xmlAddNextSibling"
    | "xmlAddPrevSibling"
    | "xmlUnlinkNode"
    | "xmlNewParserCtxt"
    | "xmlCtxtSetErrorHandler"
    | "xmlReadString"
    | "xmlFreeParserCtxt"
    | "error"
    | "XmlTreeCommonStruct"
    | "xmlSaveToIO"
    | "xmlSaveSetIndentString"
    | "xmlSaveTree"
    | "xmlSaveClose"
    | "xmlDocGetRootElement"
    | "xmlNewCDataBlock"
    | "xmlNewDocComment"
    | "xmlNewDocNode"
    | "xmlNewDocText"
    | "xmlNewNs"
    | "XmlNodeStruct"
    | "xmlNodeSetContent"
    | "XmlNsStruct"
    | "xmlSearchNs"
    | "xmlSetNs"
  > & {
    xmlNewDoc(version: string): number;
    createNode(nodePtr: number): import("libxml2-wasm").XmlNode;
  };

const loadPath: Record<string, () => Promise<unknown>> = {
  "nokogiri/extension": () => import("./extension.js"),
};

export const Nokogiri = { name: "Nokogiri", loadPath, XML, HTML5, CSS } as {
  name: string;
  loadPath: Record<string, () => Promise<unknown>>;
  /** @noRailsEquivalent PERMANENT */
  LibXml2?: LibXml2;
  XML: typeof XML;
  HTML5: typeof HTML5;
  CSS: typeof CSS;
  VersionInfo: typeof VersionInfo;
  LIBXML_COMPILED_VERSION?: string;
  LIBXML_LOADED_VERSION?: string;
  LIBXSLT_COMPILED_VERSION?: string;
  LIBXSLT_LOADED_VERSION?: string;
  PACKAGED_LIBRARIES?: boolean;
  PRECOMPILED_LIBRARIES?: boolean;
  LIBXML2_PATCHES?: string[];
  LIBXML_ICONV_ENABLED?: boolean;
  LIBXML_ZLIB_ENABLED?: boolean;
  LIBXML_HTTP_ENABLED?: boolean;
  LIBXSLT_DATETIME_ENABLED?: boolean;
};
constSet(TopLevel, "Nokogiri", Nokogiri);

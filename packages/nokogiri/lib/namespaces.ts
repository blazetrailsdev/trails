import { TopLevel, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import { XML } from "./xml.js";
import type { Node } from "./html5/node.js";
import type { Document as Html5Document } from "./html5/document.js";
import type { DocumentFragment as Html5DocumentFragment } from "./html5/document-fragment.js";
import type { Node as CssNode } from "./css/node.js";
import type { Parser as CssParser } from "./css/parser.js";
import type { SelectorCache } from "./css/selector-cache.js";
import type { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import type { XPathVisitor } from "./css/xpath-visitor.js";
import type { Tokenizer } from "./css/tokenizer.js";
import type { parse, xpathFor } from "./css.js";
import type { ClassResolver } from "./class-resolver.js";
import type { VersionInfo } from "./version/info.js";

export { XML };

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

export const XPath = { name: "Nokogiri::XML::XPath" } as typeof XML.XPath;
constSet(XML, "XPath", XPath);

export const SAX = { name: "Nokogiri::XML::SAX" } as typeof XML.SAX;
constSet(XML, "SAX", SAX);

export const CSS = { name: "Nokogiri::CSS" } as {
  name: string;
  Node: typeof CssNode;
  Parser: typeof CssParser;
  SelectorCache: typeof SelectorCache;
  SyntaxError: typeof CssSyntaxError;
  XPathVisitor: typeof XPathVisitor;
  Tokenizer: typeof Tokenizer;
  parse: typeof parse;
  xpathFor: typeof xpathFor;
};

export type LibXml2 = typeof import("libxml2-wasm") & {
  XmlDocument: { getInstance(ptr: number): import("libxml2-wasm").XmlDocument };
} & Pick<
    typeof import("libxml2-wasm/lib/libxml2.mjs"),
    | "allocCStringArray"
    | "free"
    | "xmlC14NExecute"
    | "xmlOutputBufferClose"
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
    | "xmlDocSetRootElement"
    | "xmlGetNodePath"
    | "xmlHasNsProp"
    | "xmlReadMemory"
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
    addFunction(func: (...args: number[]) => number, sig: string): number;
    xmlOutputBufferCreateIO(handler: import("libxml2-wasm").XmlOutputBufferHandler): number;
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
  ClassResolver: typeof ClassResolver;
  VersionInfo: typeof VersionInfo;
  VERSION: string;
  VERSION_INFO: ReturnType<VersionInfo["toHash"]>;
  LIBXML_MEMORY_MANAGEMENT?: string;
  LIBXSLT_PATCHES?: string[] | null;
  OTHER_LIBRARY_VERSIONS?: string;
  JAR_DEPENDENCIES?: Record<string, string>;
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

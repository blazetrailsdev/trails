import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import { XML } from "./xml.js";
import { HTML5 } from "./html5.js";
import type { Document as Html4Document } from "./html4/document.js";
import type { ElementDescription } from "./html4/element-description.js";
import type { Node as CssNode } from "./css/node.js";
import type { Parser as CssParser } from "./css/parser.js";
import type { SelectorCache } from "./css/selector-cache.js";
import type { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import type { XPathVisitor } from "./css/xpath-visitor.js";
import type { Tokenizer } from "./css/tokenizer.js";
import type { parse, xpathFor } from "./css.js";
import type { SyntaxError as NokogiriSyntaxError } from "./syntax-error.js";
import type { ClassResolver } from "./class-resolver.js";
import type { VersionInfo } from "./version/info.js";

export { XML };

export { HTML5 };

export const HTML4 = { name: "Nokogiri::HTML4" } as {
  name: string;
  Document: typeof Html4Document;
  ElementDescription: typeof ElementDescription;
};

export const XPath = { name: "Nokogiri::XML::XPath" } as typeof XML.XPath;
constSet(XML, "XPath", XPath);

export const PP = { name: "Nokogiri::XML::PP" } as typeof XML.PP;
constSet(XML, "PP", PP);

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
} & Omit<
    typeof import("libxml2-wasm/lib/libxml2.mjs"),
    | "XmlDocStruct"
    | "XmlErrorStruct"
    | "XmlNodeStruct"
    | "XmlNsStruct"
    | "XmlTreeCommonStruct"
    | "htmlNewDoc"
    | "htmlTagLookup"
    | "xmlAddDocEntity"
    | "xmlCreateFileParserCtxt"
    | "xmlCreateIntSubset"
    | "xmlCreateMemoryParserCtxt"
    | "xmlEncodeSpecialChars"
    | "xmlGetNoNsProp"
    | "xmlGetNsProp"
    | "xmlGetProp"
    | "xmlHashScan"
    | "xmlNewDoc"
    | "xmlNewDocPI"
    | "xmlNodeSetName"
    | "xmlReadIO"
    | "xmlSplitQName2"
    | "xmlStrdup"
    | "xmlSwitchEncodingName"
  > & {
    htmlNewDoc(uri: string | null, externalId: string | null): number;
    htmlTagLookup(tag: string): number;
    xmlCreateFileParserCtxt(filename: string): number;
    xmlCreateMemoryParserCtxt(buffer: string | Uint8Array): number;
    xmlSwitchEncodingName(ctxt: number, encoding: string): number;
    HtmlElemDescStruct: Record<
      | "name"
      | "startTag"
      | "endTag"
      | "saveEndTag"
      | "empty"
      | "depr"
      | "isinline"
      | "desc"
      | "subelts"
      | "defaultsubelt"
      | "attrsOpt"
      | "attrsDepr"
      | "attrsReq",
      (ptr: number) => number
    >;
    xmlCreateIntSubset(
      doc: number,
      name: string | null,
      externalId: string | null,
      systemId: string | null,
    ): number;
    xmlEncodeSpecialChars(doc: number, input: string): string;
    xmlGetNoNsProp(node: number, name: string): string | null;
    xmlGetNsProp(node: number, name: string, nameSpace: string): string | null;
    xmlGetProp(node: number, name: string): string | null;
    xmlNodeSetName(node: number, name: string | null): void;
    xmlSplitQName2(name: string): [name: string | null, prefix: string | null];
    xmlStrdup(cur: string): number;
    xmlNewDoc(version: string): number;
    xmlNewDocPI(doc: number, name: string, content: string): number;
    xmlAddDocEntity(
      doc: number,
      name: string | null,
      type: number,
      externalId: string | null,
      systemId: string | null,
      content: string | null,
    ): number;
    xmlReadIO(
      ioread: number,
      ioclose: number,
      ioctx: number,
      url: string | null,
      encoding: string | null,
      options: number,
    ): number;
    preloadInputFile(filename: string): Promise<void>;
    xmlHashScan<T>(
      hash: number,
      scan: (payload: number, data: T, name: string) => void,
      data: T,
    ): void;
    XmlTreeCommonStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlTreeCommonStruct & {
      setNext(ptr: number, next: number): void;
      setPrev(ptr: number, prev: number): void;
    };
    XmlAttributeStruct: {
      atype(ptr: number): number;
      defaultValue(ptr: number): number;
      tree(ptr: number): number;
    };
    XmlEnumerationStruct: { next(ptr: number): number; name(ptr: number): number };
    XmlEntityStruct: {
      orig(ptr: number): number;
      content(ptr: number): number;
      length(ptr: number): number;
      etype(ptr: number): number;
      ExternalID(ptr: number): number;
      SystemID(ptr: number): number;
    };
    XmlDocStruct: {
      version(ptr: number): string;
      extSubset(ptr: number): number;
      encoding(ptr: number): number;
      setEncoding(ptr: number, encoding: number): void;
      URL(ptr: number): number;
    };
    XmlNodeStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlNodeStruct & {
      setNamespace(ptr: number, ns: number): void;
      setNsDef(ptr: number, ns: number): void;
    };
    XmlNsStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlNsStruct & {
      setNext(ptr: number, next: number): void;
      prefix_(ptr: number): number;
      setPrefix(ptr: number, prefix: number): void;
    };
    XmlSAXHandlerStruct: { size: number; set(ptr: number, field: string, value: number): void };
    XmlParserCtxtStruct: {
      sax(ptr: number): number;
      setSax(ptr: number, sax: number): void;
      setUserData(ptr: number, userData: number): void;
      myDoc(ptr: number): number;
      version(ptr: number): number;
      encoding(ptr: number): number;
      standalone(ptr: number): number;
      input(ptr: number): number;
      setDisableSAX(ptr: number, disableSAX: number): void;
    };
    XmlParserInputStruct: Record<"line" | "col" | "encoding", (ptr: number) => number>;
    XmlErrorStruct: Record<string, (ptr: number) => number>;
    XmlDtdStruct: {
      attributes(ptr: number): number;
      ExternalID(ptr: number): number;
      SystemID(ptr: number): number;
    };
    addFunction(func: (...args: number[]) => number | void, sig: string): number;
    xmlOutputBufferCreateIO(handler: import("libxml2-wasm").XmlOutputBufferHandler): number;
    createNode(nodePtr: number): import("libxml2-wasm").XmlNode;
  };

const loadPath: Record<string, () => Promise<unknown>> = {
  "nokogiri/extension": () => import("./extension.js"),
};

export const Nokogiri = { name: "Nokogiri", loadPath, XML, HTML4, HTML5, CSS } as {
  name: string;
  loadPath: Record<string, () => Promise<unknown>>;
  /** @noRailsEquivalent PERMANENT */
  LibXml2?: LibXml2;
  XML: typeof XML;
  HTML4: typeof HTML4;
  HTML5: typeof HTML5;
  CSS: typeof CSS;
  ClassResolver: typeof ClassResolver;
  SyntaxError: typeof NokogiriSyntaxError;
  VersionInfo: typeof VersionInfo;
  VERSION: string;
  VERSION_INFO?: ReturnType<VersionInfo["toHash"]>;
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

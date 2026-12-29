import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import { XML } from "./xml.js";
import { HTML4 } from "./html4.js";
import { HTML5 } from "./html5.js";
import type { Node as CssNode } from "./css/node.js";
import type { Parser as CssParser } from "./css/parser.js";
import type { SelectorCache } from "./css/selector-cache.js";
import type { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import type { XPathVisitor } from "./css/xpath-visitor.js";
import type { Tokenizer } from "./css/tokenizer.js";
import type { parse as cssParse, xpathFor } from "./css.js";
import type { SyntaxError as NokogiriSyntaxError } from "./syntax-error.js";
import type { ClassResolver } from "./class-resolver.js";
import type { Gumbo } from "./gumbo.js";
import type { VersionInfo } from "./version/info.js";
import type { Readable } from "./readable.js";
import type { Document } from "./xml/document.js";
import type { ParseOptions } from "./xml/parse-options.js";

export { XML };

export { HTML4 };

export { HTML5 };

constSet(HTML4, "SAX", { name: "Nokogiri::HTML4::SAX" });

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
  parse: typeof cssParse;
  xpathFor: typeof xpathFor;
};

export type LibXml2 = typeof import("libxml2-wasm") & {
  XmlDocument: {
    getInstance(ptr: number): import("libxml2-wasm").XmlDocument;
    getDisposableInternal(): {
      free: (ptr: number) => void;
      finalization: FinalizationRegistry<number>;
    };
  };
} & Omit<
    typeof import("libxml2-wasm/lib/libxml2.mjs"),
    | "XmlDocStruct"
    | "XmlAttrStruct"
    | "XmlErrorStruct"
    | "XmlNodeStruct"
    | "XmlNsStruct"
    | "XmlTreeCommonStruct"
    | "htmlCreateFileParserCtxt"
    | "htmlCreateMemoryParserCtxt"
    | "htmlCreatePushParserCtxt"
    | "htmlNewDoc"
    | "htmlParseChunk"
    | "htmlReadIO"
    | "htmlReadMemory"
    | "htmlTagLookup"
    | "xmlAddDocEntity"
    | "xmlAddIDSafe"
    | "xmlCreateFileParserCtxt"
    | "xmlCreateIntSubset"
    | "xmlCreateMemoryParserCtxt"
    | "xmlCreatePushParserCtxt"
    | "xmlDictLookup"
    | "xmlEncodeEntitiesReentrant"
    | "xmlEncodeSpecialChars"
    | "xmlGetNoNsProp"
    | "xmlGetNsProp"
    | "xmlGetProp"
    | "xmlHashScan"
    | "xmlNewDoc"
    | "xmlNewDocPI"
    | "xmlNewDocProp"
    | "xmlNewDtd"
    | "xmlNodeSetName"
    | "xmlReadIO"
    | "xmlNodeSetContent"
    | "xmlSplitQName2"
    | "xmlSplitQName3"
    | "xmlStrdup"
    | "xmlParseCharEncoding"
    | "xmlParseChunk"
    | "xmlParseInNodeContext"
    | "xmlSchemaValidateFile"
    | "xmlNoNetExternalEntityLoader"
    | "xmlSwitchEncodingName"
  > & {
    htmlCreateFileParserCtxt(filename: string, encoding: string | null): number;
    htmlCreateMemoryParserCtxt(buffer: string | Uint8Array): number;
    htmlCreatePushParserCtxt(
      sax: number,
      userData: number,
      filename: string | null,
      enc: number,
    ): number;
    htmlNewDoc(uri: string | null, externalId: string | null): number;
    htmlNewDocNoDtD(uri: string | null, externalId: string | null): number;
    htmlParseChunk(ctxt: number, chunk: string | Uint8Array, terminate: number): number;
    htmlReadIO(
      ioread: number,
      ioclose: number,
      ioctx: number,
      url: string | null,
      encoding: string | null,
      options: number,
    ): number;
    htmlReadMemory(
      buffer: string | Uint8Array,
      url: string | null,
      encoding: string | null,
      options: number,
    ): number;
    htmlTagLookup(tag: string): number;
    xmlCreateFileParserCtxt(filename: string): number;
    xmlCreateMemoryParserCtxt(buffer: string | Uint8Array): number;
    xmlCreatePushParserCtxt(sax: number, userData: number, filename: string | null): number;
    xmlParseCharEncoding(name: string): number;
    xmlParseChunk(ctxt: number, chunk: string | Uint8Array, terminate: number): number;
    xmlParseInNodeContext(
      node: number,
      data: string | Uint8Array,
      options: number,
    ): [error: number, list: number];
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
    xmlEncodeEntitiesReentrant(doc: number, input: string): string;
    xmlEncodeSpecialChars(doc: number, input: string): string;
    xmlGetNoNsProp(node: number, name: string): string | null;
    xmlGetNsProp(node: number, name: string, nameSpace: string): string | null;
    xmlGetProp(node: number, name: string): string | null;
    xmlNodeSetName(node: number, name: string | null): void;
    xmlSplitQName2(name: string): [name: string | null, prefix: string | null];
    xmlNodeSetContent(node: number, content: string | null): number;
    xmlSplitQName3(name: string): [localName: string | null, len: number];
    xmlStrdup(cur: string): number;
    xmlAddIDSafe(attr: number, value: string): number;
    xmlDictLookup(dict: number, name: string, len: number): number;
    xmlNewDoc(version: string): number;
    xmlNewDocPI(doc: number, name: string, content: string): number;
    xmlNewDocProp(doc: number, name: string, value: string | null): number;
    xmlNewDtd(
      doc: number,
      name: string | null,
      externalId: string | null,
      systemId: string | null,
    ): number;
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
    localInputFiles(prepare: () => Promise<() => unknown>): Promise<string[]>;
    preloadInputFile<T>(parse: () => T, ...filenames: string[]): Promise<T>;
    readLocalInputFiles<T>(parse: () => T): T;
    xmlNoNetExternalEntityLoader(): number;
    xmlSchemaValidateFile(ctxt: number, filename: string, options: number): number;
    xmlHashScan<T>(
      hash: number,
      scan: (payload: number, data: T, name: string) => void,
      data: T,
    ): void;
    XmlTreeCommonStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlTreeCommonStruct & {
      cName(ptr: number): number;
      setType(ptr: number, type: number): void;
      setName(ptr: number, name: number): void;
      setChildren(ptr: number, children: number): void;
      setLast(ptr: number, last: number): void;
      setParent(ptr: number, parent: number): void;
      setNext(ptr: number, next: number): void;
      setPrev(ptr: number, prev: number): void;
      setDoc(ptr: number, doc: number): void;
    };
    XmlAttrStruct: { size: number; setNs(ptr: number, ns: number): void };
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
      dict(ptr: number): number;
    };
    XmlNodeStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlNodeStruct & {
      setContent(ptr: number, content: number): void;
      setNamespace(ptr: number, ns: number): void;
      setProperties(ptr: number, properties: number): void;
      setNsDef(ptr: number, ns: number): void;
      setPsvi(ptr: number, psvi: number): void;
      setLine(ptr: number, line: number): void;
    };
    XmlNsStruct: typeof import("libxml2-wasm/lib/libxml2.mjs").XmlNsStruct & {
      setNext(ptr: number, next: number): void;
      href_(ptr: number): number;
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
      elements(ptr: number): number;
      attributes(ptr: number): number;
      entities(ptr: number): number;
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

function parse(
  string: string | Uint8Array | Readable | null,
  url: string | null = null,
  encoding: string | null = null,
  options: ParseOptions | number | null = null,
  block?: (doc: Document) => void,
): Document {
  let doc: Document;
  if (
    rbObjRespondTo(string, "read") ||
    /^\s*<(?:!DOCTYPE\s+)?html[\s>]/im.test(
      string instanceof Uint8Array
        ? new TextDecoder("latin1").decode(string.subarray(0, 512))
        : (string as string).slice(0, 512),
    )
  ) {
    doc = Nokogiri.HTML4(string, url, encoding, options ?? XML.ParseOptions.DEFAULT_HTML);
  } else {
    doc = Nokogiri.XML(string as string, url, encoding, options ?? XML.ParseOptions.DEFAULT_XML);
  }
  if (block !== undefined) block(doc);
  return doc;
}

export const Nokogiri = { name: "Nokogiri", loadPath, parse, XML, HTML4, HTML5, CSS } as {
  name: string;
  parse: typeof parse;
  loadPath: Record<string, () => Promise<unknown>>;
  /** @noRailsEquivalent PERMANENT */
  LibXml2?: LibXml2;
  /** @noRailsEquivalent PERMANENT */
  dealloc?: (doc: number) => void;
  XML: typeof XML;
  HTML4: typeof HTML4;
  HTML5: typeof HTML5;
  CSS: typeof CSS;
  Gumbo: typeof Gumbo;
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

import * as libxml2 from "libxml2-wasm";
import {
  addFunction,
  allocCStringArray,
  error,
  free,
  getValue,
  setValue,
  UTF8ToString,
  htmlTagLookup,
  xmlAddDocEntity as _xmlAddDocEntity,
  xmlCopyDoc,
  xmlCopyNode,
  xmlDocCopyNode,
  xmlNewDocFragment,
  xmlNewDocPI as _xmlNewDocPI,
  xmlParseInNodeContext,
  xmlReadIO,
  xmlXIncludeProcessTreeFlags,
  xmlXIncludeSetFlags,
  xmlC14NExecute,
  xmlOutputBufferClose,
  xmlOutputBufferCreateIO,
  xmlAddChild,
  xmlAddNextSibling,
  xmlAddPrevSibling,
  xmlCtxtSetErrorHandler,
  xmlDocGetRootElement,
  xmlDocSetRootElement,
  xmlFreeDtd,
  xmlFreeNode,
  xmlFreeParserCtxt,
  xmlGetIntSubset,
  xmlGetNodePath,
  xmlHasNsProp,
  xmlNewCDataBlock,
  xmlNewDoc as _xmlNewDoc,
  xmlNewDocComment,
  xmlNewDocNode,
  xmlNewDocText,
  xmlNewNs,
  xmlNewReference,
  XmlDocStruct as _XmlDocStruct,
  XmlNodeStruct,
  xmlNodeSetContent,
  XmlNsStruct,
  xmlNewParserCtxt,
  xmlReadMemory,
  xmlReadString,
  XmlTreeCommonStruct as _XmlTreeCommonStruct,
  xmlSaveClose,
  xmlSaveSetIndentString,
  xmlSaveToIO,
  xmlSaveTree,
  xmlSearchNs,
  xmlSetNs,
  xmlUnlinkNode,
} from "libxml2-wasm/lib/libxml2.mjs";
import { createNode } from "libxml2-wasm/lib/nodes.mjs";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Nokogiri, type LibXml2 } from "./namespaces.js";
import { VersionInfo } from "./version/info.js";

declare module "libxml2-wasm/lib/libxml2.mjs" {
  export function addFunction(func: (...args: number[]) => number, sig: string): number;
  export function xmlOutputBufferCreateIO(handler: libxml2.XmlOutputBufferHandler): number;
}

declare module "libxml2-wasm/lib/nodes.mjs" {
  export function createNode(nodePtr: number): XmlNode;
}

function withCStrings(
  process: (...args: number[]) => number,
  ...strings: (string | null)[]
): number {
  const buf = allocCStringArray(strings.filter((string) => string !== null));
  let index = 0;
  try {
    return process(
      ...strings.map((string) => (string === null ? 0 : getValue(buf + 4 * index++, "*"))),
    );
  } finally {
    free(buf);
  }
}

function xmlNewDoc(version: string): number {
  return withCStrings(_xmlNewDoc, version);
}

function xmlNewDocPI(doc: number, name: string, content: string): number {
  return withCStrings((cName, cContent) => _xmlNewDocPI(doc, cName, cContent), name, content);
}

function xmlAddDocEntity(
  doc: number,
  name: string | null,
  type: number,
  externalId: string | null,
  systemId: string | null,
  content: string | null,
): number {
  return withCStrings(
    (cName, cExternalId, cSystemId, cContent) =>
      _xmlAddDocEntity(doc, cName, type, cExternalId, cSystemId, cContent),
    name,
    externalId,
    systemId,
    content,
  );
}

const XmlTreeCommonStruct = {
  ..._XmlTreeCommonStruct,
  setNext: (ptr: number, next: number): void => setValue(ptr + 24, next, "*"),
  setPrev: (ptr: number, prev: number): void => setValue(ptr + 28, prev, "*"),
};

const XmlAttributeStruct = {
  atype: (ptr: number): number => getValue(ptr + 40, "i32"),
  defaultValue: (ptr: number): number => getValue(ptr + 48, "*"),
  tree: (ptr: number): number => getValue(ptr + 52, "*"),
};

const XmlEnumerationStruct = {
  next: (ptr: number): number => getValue(ptr, "*"),
  name: (ptr: number): number => getValue(ptr + 4, "*"),
};

const XmlEntityStruct = {
  orig: (ptr: number): number => getValue(ptr + 36, "*"),
  content: (ptr: number): number => getValue(ptr + 40, "*"),
  length: (ptr: number): number => getValue(ptr + 44, "i32"),
  etype: (ptr: number): number => getValue(ptr + 48, "i32"),
  ExternalID: (ptr: number): number => getValue(ptr + 52, "*"),
  SystemID: (ptr: number): number => getValue(ptr + 56, "*"),
};

const XmlDtdStruct = {
  ExternalID: (ptr: number): number => getValue(ptr + 52, "*"),
  SystemID: (ptr: number): number => getValue(ptr + 56, "*"),
};

const XmlDocStruct = {
  version: _XmlDocStruct.version,
  extSubset: (ptr: number): number => getValue(ptr + 48, "*"),
};

Nokogiri.LibXml2 = {
  XmlAttributeStruct,
  XmlDocStruct,
  XmlDtdStruct,
  XmlEntityStruct,
  XmlEnumerationStruct,
  ...libxml2,
  addFunction,
  allocCStringArray,
  error,
  free,
  getValue,
  setValue,
  UTF8ToString,
  htmlTagLookup,
  xmlAddDocEntity,
  xmlCopyDoc,
  xmlCopyNode,
  xmlDocCopyNode,
  xmlNewDocFragment,
  xmlNewDocPI,
  xmlParseInNodeContext,
  xmlReadIO,
  xmlXIncludeProcessTreeFlags,
  xmlXIncludeSetFlags,
  xmlC14NExecute,
  xmlOutputBufferClose,
  xmlOutputBufferCreateIO,
  xmlAddChild,
  xmlAddNextSibling,
  xmlAddPrevSibling,
  xmlCtxtSetErrorHandler,
  xmlDocGetRootElement,
  xmlDocSetRootElement,
  xmlFreeDtd,
  xmlFreeNode,
  xmlFreeParserCtxt,
  xmlGetIntSubset,
  xmlGetNodePath,
  xmlHasNsProp,
  createNode,
  xmlNewCDataBlock,
  xmlNewDoc,
  xmlNewDocComment,
  xmlNewDocNode,
  xmlNewDocText,
  xmlNewNs,
  xmlNewReference,
  XmlNodeStruct,
  xmlNodeSetContent,
  XmlNsStruct,
  xmlNewParserCtxt,
  xmlReadMemory,
  xmlReadString,
  XmlTreeCommonStruct,
  xmlSaveClose,
  xmlSaveSetIndentString,
  xmlSaveToIO,
  xmlSaveTree,
  xmlSearchNs,
  xmlSetNs,
  xmlUnlinkNode,
} as LibXml2;

Nokogiri.LIBXML_MEMORY_MANAGEMENT = "default";

Nokogiri.LIBXML_COMPILED_VERSION = "2.15.1";
Nokogiri.LIBXML_LOADED_VERSION = "21501";

Nokogiri.PACKAGED_LIBRARIES = true;
Nokogiri.PRECOMPILED_LIBRARIES = true;
Nokogiri.LIBXML2_PATCHES = [];

Nokogiri.LIBXML_ICONV_ENABLED = false;
Nokogiri.LIBXML_ZLIB_ENABLED = false;
Nokogiri.LIBXML_HTTP_ENABLED = false;

for (const warning of VersionInfo.instance().warnings()) {
  warn(`WARNING: ${warning}`);
}

Nokogiri.VERSION_INFO = VersionInfo.instance().toHash();

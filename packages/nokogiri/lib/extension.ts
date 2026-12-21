import * as libxml2 from "libxml2-wasm";
import {
  addFunction,
  allocCStringArray,
  error,
  free,
  getValue,
  setValue,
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
  XmlTreeCommonStruct,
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
  export function getValue(ptr: number, type: string): number;
  export function setValue(ptr: number, value: number, type: string): void;
  export function htmlTagLookup(...args: number[]): number;
  export function xmlAddDocEntity(...args: number[]): number;
  export function xmlCopyDoc(...args: number[]): number;
  export function xmlCopyNode(...args: number[]): number;
  export function xmlDocCopyNode(...args: number[]): number;
  export function xmlNewDocFragment(...args: number[]): number;
  export function xmlNewDocPI(...args: number[]): number;
  export function xmlParseInNodeContext(...args: number[]): number;
  export function xmlReadIO(...args: number[]): number;
  export function xmlXIncludeProcessTreeFlags(...args: number[]): number;
  export function xmlXIncludeSetFlags(...args: number[]): number;
}

declare module "libxml2-wasm/lib/nodes.mjs" {
  export function createNode(nodePtr: number): XmlNode;
}

function xmlNewDoc(version: string): number {
  const buf = allocCStringArray([version]);
  try {
    return (_xmlNewDoc as unknown as (version: number) => number)(buf + 8);
  } finally {
    free(buf);
  }
}

const XmlAttributeStruct = {
  defaultValue: (ptr: number): string | null =>
    XmlNodeStruct.nsDef(ptr) ? XmlNsStruct.href(ptr + 40) : null,
};

/** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
const XmlDtdStruct = {
  ExternalID: (ptr: number): string | null =>
    XmlNsStruct.next(ptr + 52) ? XmlNsStruct.href(ptr + 44) : null,
  SystemID: (ptr: number): string | null =>
    XmlNsStruct.next(ptr + 56) ? XmlNsStruct.href(ptr + 48) : null,
};

/** @noRailsEquivalent CONVERGEABLE nokogiri-libxml2-wasm-export-missing-c-functions */
const XmlDocStruct = {
  version: _XmlDocStruct.version,
  extSubset: (ptr: number): number => XmlNsStruct.next(ptr + 48),
};

Nokogiri.LibXml2 = {
  XmlAttributeStruct,
  XmlDocStruct,
  XmlDtdStruct,
  ...libxml2,
  addFunction,
  allocCStringArray,
  error,
  free,
  getValue,
  setValue,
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

import * as libxml2 from "libxml2-wasm";
import {
  addFunction,
  allocCStringArray,
  error,
  free,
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
import { Nokogiri, type LibXml2 } from "./namespaces.js";

declare module "libxml2-wasm/lib/libxml2.mjs" {
  export function addFunction(func: (...args: number[]) => number, sig: string): number;
  export function xmlOutputBufferCreateIO(handler: libxml2.XmlOutputBufferHandler): number;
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

Nokogiri.LibXml2 = {
  XmlAttributeStruct,
  XmlDtdStruct,
  ...libxml2,
  addFunction,
  allocCStringArray,
  error,
  free,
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

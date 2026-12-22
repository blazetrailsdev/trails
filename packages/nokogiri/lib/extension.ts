import * as libxml2 from "libxml2-wasm";
import * as cFunctions from "libxml2-wasm/lib/libxml2.mjs";
import { createNode, forNodeType } from "libxml2-wasm/lib/nodes.mjs";
import { File } from "@blazetrails/ruby-compat/file";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Nokogiri, type LibXml2 } from "./namespaces.js";
import { VersionInfo } from "./version/info.js";

declare module "libxml2-wasm/lib/libxml2.mjs" {
  export function addFunction(func: (...args: number[]) => number | void, sig: string): number;
  export function xmlOutputBufferCreateIO(handler: libxml2.XmlOutputBufferHandler): number;
}

declare module "libxml2-wasm/lib/nodes.mjs" {
  export function createNode(nodePtr: number): XmlNode;
  export function forNodeType(nodeType: number): (constructor: typeof XmlNode) => typeof XmlNode;
}

for (const nodeType of [11, 19, 20]) {
  forNodeType(nodeType)(class extends libxml2.XmlTreeNode {});
}

const { addFunction, allocCStringArray, free, getValue, setValue } = cFunctions;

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

function htmlTagLookup(tag: string): number {
  return withCStrings(cFunctions.htmlTagLookup, tag);
}

function xmlNewDoc(version: string): number {
  return withCStrings(cFunctions.xmlNewDoc, version);
}

function xmlNewDocPI(doc: number, name: string, content: string): number {
  return withCStrings(
    (cName, cContent) => cFunctions.xmlNewDocPI(doc, cName, cContent),
    name,
    content,
  );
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
      cFunctions.xmlAddDocEntity(doc, cName, type, cExternalId, cSystemId, cContent),
    name,
    externalId,
    systemId,
    content,
  );
}

function xmlReadIO(
  ioread: number,
  ioclose: number,
  ioctx: number,
  url: string | null,
  encoding: string | null,
  options: number,
): number {
  return withCStrings(
    (cUrl, cEnc) => cFunctions.xmlReadIO(ioread, ioclose, ioctx, cUrl, cEnc, options),
    url,
    encoding,
  );
}

const hashScans: [scan: (payload: number, data: unknown, name: string) => void, data: unknown][] =
  [];
const hashScanner = addFunction((payload, _data, name) => {
  const [scan, data] = hashScans.at(-1)!;
  scan(payload, data, cFunctions.UTF8ToString(name));
}, "viii");

function xmlHashScan<T>(
  hash: number,
  scan: (payload: number, data: T, name: string) => void,
  data: T,
): void {
  hashScans.push([scan as (typeof hashScans)[number][0], data]);
  try {
    cFunctions.xmlHashScan(hash, hashScanner, 0);
  } finally {
    hashScans.pop();
  }
}

const inputProvider = new (class extends libxml2.XmlBufferInputProvider {
  override open(filename: string): number | undefined {
    const fd = super.open(filename);
    this.removeBuffer(filename);
    return fd;
  }
})({});
libxml2.xmlRegisterInputProvider(inputProvider);

async function preloadInputFile(filename: string): Promise<void> {
  inputProvider.addBuffer(filename, await File.binreadAsync(filename));
}

const HtmlElemDescStruct: LibXml2["HtmlElemDescStruct"] = {
  name: (ptr) => getValue(ptr, "*"),
  startTag: (ptr) => getValue(ptr + 4, "i8"),
  endTag: (ptr) => getValue(ptr + 5, "i8"),
  saveEndTag: (ptr) => getValue(ptr + 6, "i8"),
  empty: (ptr) => getValue(ptr + 7, "i8"),
  depr: (ptr) => getValue(ptr + 8, "i8"),
  isinline: (ptr) => getValue(ptr + 10, "i8"),
  desc: (ptr) => getValue(ptr + 12, "*"),
  subelts: (ptr) => getValue(ptr + 16, "*"),
  defaultsubelt: (ptr) => getValue(ptr + 20, "*"),
  attrsOpt: (ptr) => getValue(ptr + 24, "*"),
  attrsDepr: (ptr) => getValue(ptr + 28, "*"),
  attrsReq: (ptr) => getValue(ptr + 32, "*"),
};

const XmlTreeCommonStruct = {
  ...cFunctions.XmlTreeCommonStruct,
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
  attributes: (ptr: number): number => getValue(ptr + 44, "*"),
  ExternalID: (ptr: number): number => getValue(ptr + 52, "*"),
  SystemID: (ptr: number): number => getValue(ptr + 56, "*"),
};

const XmlDocStruct = {
  version: cFunctions.XmlDocStruct.version,
  extSubset: (ptr: number): number => getValue(ptr + 48, "*"),
};

const XmlErrorStruct: Record<string, (ptr: number) => number> = {
  domain: (ptr) => getValue(ptr, "i32"),
  code: (ptr) => getValue(ptr + 4, "i32"),
  message: (ptr) => getValue(ptr + 8, "*"),
  level: (ptr) => getValue(ptr + 12, "i32"),
  file: (ptr) => getValue(ptr + 16, "*"),
  line: (ptr) => getValue(ptr + 20, "i32"),
  str1: (ptr) => getValue(ptr + 24, "*"),
  str2: (ptr) => getValue(ptr + 28, "*"),
  str3: (ptr) => getValue(ptr + 32, "*"),
  int1: (ptr) => getValue(ptr + 36, "i32"),
  int2: (ptr) => getValue(ptr + 40, "i32"),
  node: (ptr) => getValue(ptr + 48, "*"),
};

Nokogiri.LibXml2 = {
  ...libxml2,
  ...cFunctions,
  createNode,
  preloadInputFile,
  HtmlElemDescStruct,
  XmlAttributeStruct,
  XmlDocStruct,
  XmlDtdStruct,
  XmlEntityStruct,
  XmlEnumerationStruct,
  XmlErrorStruct,
  XmlTreeCommonStruct,
  htmlTagLookup,
  xmlAddDocEntity,
  xmlHashScan,
  xmlNewDoc,
  xmlNewDocPI,
  xmlReadIO,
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

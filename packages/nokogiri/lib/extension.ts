import * as libxml2 from "libxml2-wasm";
import * as cFunctions from "libxml2-wasm/lib/libxml2.mjs";
import { createNode, forNodeType } from "libxml2-wasm/lib/nodes.mjs";
import { File } from "@blazetrails/ruby-compat/file";
import { b } from "@blazetrails/ruby-compat/string/b";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { RFC2396_PARSER } from "@blazetrails/ruby-compat/uri/common";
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
forNodeType(13)(class extends libxml2.XmlNode {});

const { addFunction, allocCStringArray, free, getValue, setValue } = cFunctions;

/** @perf 1.3x — PERMANENT */
function withCStrings(
  process: (...args: number[]) => number,
  ...strings: (string | null)[]
): number {
  if (strings.every((string) => string === null)) return process(...strings.map(() => 0));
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

function withBuffer(
  process: (buffer: number, size: number) => number,
  string: string | Uint8Array,
): number {
  const bytes = b(string);
  const buffer = cFunctions.malloc(bytes.length + 1);
  cFunctions.heapU8().set(bytes, buffer);
  cFunctions.heapU8()[buffer + bytes.length] = 0;
  try {
    return process(buffer, bytes.length);
  } finally {
    free(buffer);
  }
}

function xmlCreateMemoryParserCtxt(buffer: string | Uint8Array): number {
  return withBuffer(cFunctions.xmlCreateMemoryParserCtxt, buffer);
}

function xmlCreateFileParserCtxt(filename: string): number {
  return withCStrings(cFunctions.xmlCreateFileParserCtxt, filename);
}

function xmlCreatePushParserCtxt(sax: number, userData: number, filename: string | null): number {
  return withCStrings(
    (cFilename) => cFunctions.xmlCreatePushParserCtxt(sax, userData, 0, 0, cFilename),
    filename,
  );
}

function xmlParseChunk(ctxt: number, chunk: string | Uint8Array, terminate: number): number {
  return withBuffer(
    (cChunk, size) => cFunctions.xmlParseChunk(ctxt, cChunk, size, terminate),
    chunk,
  );
}

function htmlCreateMemoryParserCtxt(buffer: string | Uint8Array): number {
  return withBuffer(cFunctions.htmlCreateMemoryParserCtxt, buffer);
}

function htmlCreateFileParserCtxt(filename: string, encoding: string | null): number {
  return withCStrings(
    (...strings) => cFunctions.htmlCreateFileParserCtxt(...(strings as [number, number])),
    filename,
    encoding,
  );
}

function htmlCreatePushParserCtxt(
  sax: number,
  userData: number,
  filename: string | null,
  enc: number,
): number {
  return withCStrings(
    (cFilename) => cFunctions.htmlCreatePushParserCtxt(sax, userData, 0, 0, cFilename, enc),
    filename,
  );
}

function htmlParseChunk(ctxt: number, chunk: string | Uint8Array, terminate: number): number {
  return withBuffer(
    (cChunk, size) => cFunctions.htmlParseChunk(ctxt, cChunk, size, terminate),
    chunk,
  );
}

function xmlParseCharEncoding(name: string): number {
  return withCStrings(cFunctions.xmlParseCharEncoding, name);
}

function xmlParseInNodeContext(
  node: number,
  data: string | Uint8Array,
  options: number,
): [error: number, list: number] {
  const lst = allocCStringArray([]);
  try {
    const error = withBuffer(
      (cData, datalen) => cFunctions.xmlParseInNodeContext(node, cData, datalen, options, lst),
      data,
    );
    return [error, getValue(lst, "*")];
  } finally {
    free(lst);
  }
}

function xmlSwitchEncodingName(ctxt: number, encoding: string): number {
  return withCStrings((cEncoding) => cFunctions.xmlSwitchEncodingName(ctxt, cEncoding), encoding);
}

function htmlNewDoc(uri: string | null, externalId: string | null): number {
  return withCStrings(
    (...strings) => cFunctions.htmlNewDoc(...(strings as [number, number])),
    uri,
    externalId,
  );
}

function htmlNewDocNoDtD(uri: string | null, externalId: string | null): number {
  const cur = htmlNewDoc(uri, externalId);
  if (uri === null && externalId === null) {
    const dtd = cFunctions.xmlGetIntSubset(cur);
    cFunctions.xmlUnlinkNode(dtd);
    cFunctions.xmlFreeDtd(dtd);
  }
  return cur;
}

function htmlReadIO(
  ioread: number,
  ioclose: number,
  ioctx: number,
  url: string | null,
  encoding: string | null,
  options: number,
): number {
  return withCStrings(
    (cUrl, cEnc) => cFunctions.htmlReadIO(ioread, ioclose, ioctx, cUrl, cEnc, options),
    url,
    encoding,
  );
}

function htmlReadMemory(
  buffer: string | Uint8Array,
  url: string | null,
  encoding: string | null,
  options: number,
): number {
  return withBuffer(
    (cBuffer, size) =>
      withCStrings(
        (cUrl, cEnc) => cFunctions.htmlReadMemory(cBuffer, size, cUrl, cEnc, options),
        url,
        encoding,
      ),
    buffer,
  );
}

function htmlTagLookup(tag: string): number {
  return withCStrings(cFunctions.htmlTagLookup, tag);
}

function takeCString(cString: number): string | null {
  if (!cString) return null;
  const string = cFunctions.UTF8ToString(cString);
  free(cString);
  return string;
}

function xmlCreateIntSubset(
  doc: number,
  name: string | null,
  externalId: string | null,
  systemId: string | null,
): number {
  return withCStrings(
    (...strings) => cFunctions.xmlCreateIntSubset(doc, ...(strings as [number, number, number])),
    name,
    externalId,
    systemId,
  );
}

function xmlEncodeEntitiesReentrant(doc: number, input: string): string {
  return takeCString(
    withCStrings((cInput) => cFunctions.xmlEncodeEntitiesReentrant(doc, cInput), input),
  )!;
}

function xmlEncodeSpecialChars(doc: number, input: string): string {
  return takeCString(
    withCStrings((cInput) => cFunctions.xmlEncodeSpecialChars(doc, cInput), input),
  )!;
}

function xmlGetNoNsProp(node: number, name: string): string | null {
  return takeCString(withCStrings((cName) => cFunctions.xmlGetNoNsProp(node, cName), name));
}

function xmlGetNsProp(node: number, name: string, nameSpace: string): string | null {
  return takeCString(
    withCStrings((cName, cNs) => cFunctions.xmlGetNsProp(node, cName, cNs), name, nameSpace),
  );
}

function xmlGetProp(node: number, name: string): string | null {
  return takeCString(withCStrings((cName) => cFunctions.xmlGetProp(node, cName), name));
}

function xmlNodeSetName(node: number, name: string | null): void {
  withCStrings((cName) => (cFunctions.xmlNodeSetName(node, cName), 0), name);
}

function xmlSplitQName2(name: string): [name: string | null, prefix: string | null] {
  const buf = allocCStringArray([name]);
  try {
    const cName = cFunctions.xmlSplitQName2(getValue(buf, "*"), buf + 4);
    return [takeCString(cName), takeCString(getValue(buf + 4, "*"))];
  } finally {
    free(buf);
  }
}

function xmlSplitQName3(name: string): [localName: string | null, len: number] {
  const buf = allocCStringArray([name]);
  try {
    const cName = getValue(buf, "*");
    const localName = cFunctions.xmlSplitQName3(cName, buf + 4);
    if (!localName) return [null, 0];
    const prefix = cFunctions.UTF8ToString(cName, getValue(buf + 4, "i32"));
    return [cFunctions.UTF8ToString(localName), prefix.length];
  } finally {
    free(buf);
  }
}

function xmlAddIDSafe(attr: number, value: string): number {
  return withCStrings((cValue) => cFunctions.xmlAddIDSafe(attr, cValue), value);
}

function xmlDictLookup(dict: number, name: string, len: number): number {
  return withCStrings((cName) => cFunctions.xmlDictLookup(dict, cName, len), name);
}

/** @perf 1.1x — PERMANENT */
function xmlStrdup(cur: string): number {
  const size = cFunctions.lengthBytesUTF8(cur) + 1;
  const ret = cFunctions.malloc(size);
  if (ret) cFunctions.stringToUTF8(cur, ret, size);
  return ret;
}

function xmlNewDoc(version: string): number {
  return withCStrings(cFunctions.xmlNewDoc, version);
}

function xmlNewDtd(
  doc: number,
  name: string | null,
  externalId: string | null,
  systemId: string | null,
): number {
  return withCStrings(
    (...strings) => cFunctions.xmlNewDtd(doc, ...(strings as [number, number, number])),
    name,
    externalId,
    systemId,
  );
}

function xmlNewDocPI(doc: number, name: string, content: string): number {
  return withCStrings(
    (cName, cContent) => cFunctions.xmlNewDocPI(doc, cName, cContent),
    name,
    content,
  );
}

function xmlNewDocProp(doc: number, name: string, value: string | null): number {
  return withCStrings((cName, cValue) => cFunctions.xmlNewDocProp(doc, cName, cValue), name, value);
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

const XML_IO_EISDIR = 1517;
const EISDIR = new Uint8Array();
const directories = new Set<string>();
const directoryFds = new Set<number>();

let missedInputFiles: Set<string> | null = null;
let readInputFiles: Set<string> | null = null;

function readInputFile(filename: string): boolean {
  if (filename.includes("://") && !FILE_URL.test(filename)) return false;
  const path = filename.replace(FILE_URL, "");
  const found = [path, RFC2396_PARSER.unescape(path)].find((name) => File.isFile(name));
  if (found === undefined) return false;
  inputProvider.addBuffer(filename, File.binread(found));
  return true;
}

const inputProvider = new (class extends libxml2.XmlBufferInputProvider {
  override match(filename: string): boolean {
    let matched = super.match(filename);
    if (!matched && readInputFiles !== null && readInputFile(filename)) {
      readInputFiles.add(filename);
      matched = true;
    }
    if (!matched) missedInputFiles?.add(filename);
    return matched;
  }

  override open(filename: string): number | undefined {
    const fd = super.open(filename);
    if (fd !== undefined && directories.has(filename)) directoryFds.add(fd);
    return fd;
  }

  override read(fd: number, buffer: Uint8Array): number {
    return directoryFds.has(fd) ? -XML_IO_EISDIR : super.read(fd, buffer);
  }

  override close(fd: number): boolean {
    directoryFds.delete(fd);
    return super.close(fd);
  }
})({});
libxml2.xmlRegisterInputProvider(inputProvider);

const FILE_URL = /^file:(?:\/\/(?:localhost)?)?(?=\/)/i;

function readLocalInputFiles<T>(parse: () => T): T {
  const previous = readInputFiles;
  const filenames = new Set<string>();
  readInputFiles = filenames;
  try {
    return parse();
  } finally {
    readInputFiles = previous;
    filenames.forEach((filename) => inputProvider.removeBuffer(filename));
  }
}

let noNetExternalEntityLoader: number | null = null;

function xmlNoNetExternalEntityLoader(): number {
  return (noNetExternalEntityLoader ??= addFunction(
    cFunctions.xmlNoNetExternalEntityLoader,
    "iiii",
  ));
}

function xmlSchemaValidateFile(ctxt: number, filename: string, options: number): number {
  return withCStrings(
    (cFilename) => cFunctions.xmlSchemaValidateFile(ctxt, cFilename, options),
    filename,
  );
}

async function preloadInputFile<T>(parse: () => T, ...filenames: string[]): Promise<T> {
  const buffers: [string, Uint8Array][] = [];
  for (const filename of filenames) {
    const path = FILE_URL.test(filename)
      ? RFC2396_PARSER.unescape(filename.replace(FILE_URL, ""))
      : filename;
    try {
      buffers.push([filename, await File.binreadAsync(path)]);
    } catch {
      if (await File.isDirectoryAsync(path)) buffers.push([filename, EISDIR]);
    }
  }
  for (const [filename, buffer] of buffers) {
    if (buffer === EISDIR) directories.add(filename);
    inputProvider.addBuffer(filename, buffer);
  }
  try {
    return parse();
  } finally {
    for (const [filename] of buffers) {
      directories.delete(filename);
      inputProvider.removeBuffer(filename);
    }
  }
}

async function localInputFiles(prepare: () => Promise<() => unknown>): Promise<string[]> {
  const filenames = new Set<string>();
  let size: number;
  do {
    size = filenames.size;
    const parse = await prepare();
    const missed = await preloadInputFile(
      () => {
        missedInputFiles = new Set();
        try {
          parse();
          return missedInputFiles;
        } finally {
          missedInputFiles = null;
        }
      },
      ...filenames,
    );
    for (const filename of missed) {
      if (!filename.includes("://") || FILE_URL.test(filename)) filenames.add(filename);
    }
  } while (filenames.size > size);
  return [...filenames];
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
  cName: (ptr: number): number => getValue(ptr + 8, "*"),
  setType: (ptr: number, type: number): void => setValue(ptr + 4, type, "i32"),
  setName: (ptr: number, name: number): void => setValue(ptr + 8, name, "*"),
  setChildren: (ptr: number, children: number): void => setValue(ptr + 12, children, "*"),
  setLast: (ptr: number, last: number): void => setValue(ptr + 16, last, "*"),
  setParent: (ptr: number, parent: number): void => setValue(ptr + 20, parent, "*"),
  setNext: (ptr: number, next: number): void => setValue(ptr + 24, next, "*"),
  setPrev: (ptr: number, prev: number): void => setValue(ptr + 28, prev, "*"),
  setDoc: (ptr: number, doc: number): void => setValue(ptr + 32, doc, "*"),
};

const XmlAttrStruct = {
  size: 52,
  setNs: (ptr: number, ns: number): void => setValue(ptr + 36, ns, "*"),
};

class XmlNodeStruct extends cFunctions.XmlNodeStruct {
  static setContent = (ptr: number, content: number): void => setValue(ptr + 40, content, "*");
  static setNamespace = (ptr: number, ns: number): void => setValue(ptr + 36, ns, "*");
  static setProperties = (ptr: number, properties: number): void =>
    setValue(ptr + 44, properties, "*");
  static setNsDef = (ptr: number, ns: number): void => setValue(ptr + 48, ns, "*");
  static setPsvi = (ptr: number, psvi: number): void => setValue(ptr + 52, psvi, "*");
  static setLine = (ptr: number, line: number): void => setValue(ptr + 56, line, "i16");
}

class XmlNsStruct extends cFunctions.XmlNsStruct {
  static setNext = (ptr: number, next: number): void => setValue(ptr, next, "*");
  static href_ = (ptr: number): number => getValue(ptr + 8, "*");
  static prefix_ = (ptr: number): number => getValue(ptr + 12, "*");
  static setPrefix = (ptr: number, prefix: number): void => setValue(ptr + 12, prefix, "*");
}

const SAX_HANDLER_FIELDS =
  "internalSubset isStandalone hasInternalSubset hasExternalSubset resolveEntity getEntity entityDecl notationDecl attributeDecl elementDecl unparsedEntityDecl setDocumentLocator startDocument endDocument startElement endElement reference characters ignorableWhitespace processingInstruction comment warning error fatalError getParameterEntity cdataBlock externalSubset initialized _private startElementNs endElementNs serror".split(
    " ",
  );

const XmlSAXHandlerStruct = {
  size: 4 * SAX_HANDLER_FIELDS.length,
  set: (ptr: number, field: string, value: number): void =>
    setValue(ptr + 4 * SAX_HANDLER_FIELDS.indexOf(field), value, "*"),
};

const XmlParserCtxtStruct = {
  sax: (ptr: number): number => getValue(ptr, "*"),
  setSax: (ptr: number, sax: number): void => setValue(ptr, sax, "*"),
  setUserData: (ptr: number, userData: number): void => setValue(ptr + 4, userData, "*"),
  myDoc: (ptr: number): number => getValue(ptr + 8, "*"),
  version: (ptr: number): number => getValue(ptr + 20, "*"),
  encoding: (ptr: number): number => getValue(ptr + 24, "*"),
  standalone: (ptr: number): number => getValue(ptr + 28, "i32"),
  input: (ptr: number): number => getValue(ptr + 36, "*"),
  setDisableSAX: (ptr: number, disableSAX: number): void => setValue(ptr + 212, disableSAX, "i32"),
};

const XmlParserInputStruct = {
  line: (ptr: number): number => getValue(ptr + 28, "i32"),
  col: (ptr: number): number => getValue(ptr + 32, "i32"),
  encoding: (ptr: number): number => getValue(ptr + 44, "*"),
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
  elements: (ptr: number): number => getValue(ptr + 40, "*"),
  attributes: (ptr: number): number => getValue(ptr + 44, "*"),
  entities: (ptr: number): number => getValue(ptr + 48, "*"),
  ExternalID: (ptr: number): number => getValue(ptr + 52, "*"),
  SystemID: (ptr: number): number => getValue(ptr + 56, "*"),
};

const XmlDocStruct = {
  version: cFunctions.XmlDocStruct.version,
  extSubset: (ptr: number): number => getValue(ptr + 48, "*"),
  encoding: (ptr: number): number => getValue(ptr + 60, "*"),
  setEncoding: (ptr: number, encoding: number): void => setValue(ptr + 60, encoding, "*"),
  URL: (ptr: number): number => getValue(ptr + 72, "*"),
  dict: (ptr: number): number => getValue(ptr + 80, "*"),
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

const documents = (
  libxml2.XmlDocument as unknown as LibXml2["XmlDocument"]
).getDisposableInternal();
const { free: xmlFreeDoc } = documents;
documents.free = (doc) => (Nokogiri.dealloc ?? xmlFreeDoc)(doc);
documents.finalization = new FinalizationRegistry(documents.free);

Nokogiri.LibXml2 = {
  ...libxml2,
  ...cFunctions,
  createNode,
  localInputFiles,
  preloadInputFile,
  readLocalInputFiles,
  HtmlElemDescStruct,
  XmlAttrStruct,
  XmlAttributeStruct,
  XmlDocStruct,
  XmlDtdStruct,
  XmlEntityStruct,
  XmlEnumerationStruct,
  XmlErrorStruct,
  XmlNodeStruct,
  XmlNsStruct,
  XmlParserCtxtStruct,
  XmlParserInputStruct,
  XmlSAXHandlerStruct,
  XmlTreeCommonStruct,
  htmlCreateFileParserCtxt,
  htmlCreateMemoryParserCtxt,
  htmlCreatePushParserCtxt,
  htmlNewDoc,
  htmlNewDocNoDtD,
  htmlParseChunk,
  htmlReadIO,
  htmlReadMemory,
  htmlTagLookup,
  xmlAddDocEntity,
  xmlAddIDSafe,
  xmlCreateFileParserCtxt,
  xmlCreateIntSubset,
  xmlCreateMemoryParserCtxt,
  xmlCreatePushParserCtxt,
  xmlDictLookup,
  xmlEncodeEntitiesReentrant,
  xmlEncodeSpecialChars,
  xmlGetNoNsProp,
  xmlGetNsProp,
  xmlGetProp,
  xmlFreeDoc,
  xmlHashScan,
  xmlNewDoc,
  xmlNewDocPI,
  xmlNewDocProp,
  xmlNewDtd,
  xmlNoNetExternalEntityLoader,
  xmlNodeSetName,
  xmlParseCharEncoding,
  xmlParseChunk,
  xmlParseInNodeContext,
  xmlReadIO,
  xmlSchemaValidateFile,
  xmlSplitQName2,
  xmlSplitQName3,
  xmlStrdup,
  xmlSwitchEncodingName,
} as LibXml2;

Nokogiri.LIBXML_MEMORY_MANAGEMENT = "default";

Nokogiri.LIBXML_COMPILED_VERSION = "2.15.1";
Nokogiri.LIBXML_LOADED_VERSION = "21501";

Nokogiri.PACKAGED_LIBRARIES = true;
Nokogiri.PRECOMPILED_LIBRARIES = true;
Nokogiri.LIBXML2_PATCHES = ["0001-Serialize-HTML-attributes-as-libxml2-2.13.patch"];

Nokogiri.LIBXML_ICONV_ENABLED = false;
Nokogiri.LIBXML_ZLIB_ENABLED = false;
Nokogiri.LIBXML_HTTP_ENABLED = false;

for (const warning of VersionInfo.instance().warnings()) {
  warn(`WARNING: ${warning}`);
}

Nokogiri.VERSION_INFO = VersionInfo.instance().toHash();

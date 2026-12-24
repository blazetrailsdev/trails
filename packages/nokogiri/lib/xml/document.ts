import type { XmlDocument as LibXmlDocument } from "libxml2-wasm";
import type { DefaultTreeAdapterMap } from "parse5";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import {
  FL_SINGLETON,
  rbBuiltinClassName,
  rbModUndefMethod,
  rbObjClassname,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { stringValue, stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { include, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";

import { XML, Nokogiri } from "../namespaces.js";

import type { DocumentFragment } from "./document-fragment.js";
import type { EntityDecl } from "./entity-decl.js";
import type { Namespace } from "./namespace.js";
import { NodeSet } from "./node-set.js";
import * as Searchable from "./searchable.js";
import {
  Node,
  nodeCaches,
  nokoXmlDocumentPinNamespace,
  nokoXmlDocumentPinNode,
  nokoXmlNamespaceWrap,
  nokoXmlNodeWrap,
  unlinkedNodes,
  nokoXmlDocumentUnwrap,
} from "./node.js";
import * as Parse5 from "./node/parse5.js";
import { isParse5Node } from "./node/parse5.js";
import { Element } from "./element.js";
import { Text } from "./text.js";
import { Comment } from "./comment.js";
import { CDATA } from "./cdata.js";
import { ParseOptions } from "./parse-options.js";
import {
  nokoIoCallbacks,
  nokoIoReadRaiseException,
  nokoIoReadResetException,
  nokoIoReadTakeException,
  type Readable,
} from "../readable.js";
import {
  nokoErrorArrayPusher,
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  SyntaxError,
} from "./syntax-error.js";
import { XPathVisitor } from "../css/xpath-visitor.js";

type Parse5Document = DefaultTreeAdapterMap["document"];

/** @perf 1.5x — PERMANENT */
const singletonProtos = new WeakMap<object, WeakMap<object, object>>();
const singletonMods = new WeakMap<object, object>();

export class Document extends Node {
  declare css: (...args: unknown[]) => NodeSet;
  declare atCss: (...args: unknown[]) => Node | null;
  declare xpath: (...args: unknown[]) => NodeSet;
  declare atXpath: (...args: unknown[]) => Node | null;

  static readonly NCNAME_START_CHAR = "A-Za-z_";
  static readonly NCNAME_CHAR = Document.NCNAME_START_CHAR + "\\-\\.0-9";
  static readonly NCNAME_RE = new RegExp(
    `^xmlns(?::([${Document.NCNAME_START_CHAR}][${Document.NCNAME_CHAR}]*))?$`,
  );

  static readonly IMPLIED_XPATH_CONTEXTS = ["//"] as const;

  errors: SyntaxError[] = [];
  private _decorators: Map<unknown, object[]> | null = null;
  namespaceInheritance = false;
  private _doc: LibXmlDocument | Parse5Document | null;

  get encoding(): string | null {
    const doc = nokoXmlDocumentUnwrap(this);
    if (isParse5Node(this._node)) return Parse5.getDocEncoding(doc);

    const libxml = Nokogiri.LibXml2!;
    const encoding = libxml.XmlDocStruct.encoding(this.pointerId);
    if (!encoding) return null;
    return libxml.UTF8ToString(encoding);
  }

  set encoding(encoding: string) {
    const doc = nokoXmlDocumentUnwrap(this);
    if (isParse5Node(this._node)) {
      Parse5.setDocEncoding(doc, stringValueCStr(encoding));
      return;
    }

    const libxml = Nokogiri.LibXml2!;
    const newEncoding = libxml.xmlStrdup(stringValueCStr(encoding));

    if (libxml.XmlDocStruct.encoding(this.pointerId)) {
      libxml.free(libxml.XmlDocStruct.encoding(this.pointerId));
    }

    libxml.XmlDocStruct.setEncoding(this.pointerId, newEncoding);
  }

  get url(): string | null {
    nokoXmlDocumentUnwrap(this);
    const libxml = Nokogiri.LibXml2!;

    const url = libxml.XmlDocStruct.URL(this.pointerId);
    if (url) return libxml.UTF8ToString(url);

    return null;
  }

  constructor(version: string | null = null, ..._args: unknown[]) {
    let cDocument = wrappedCDocument.current;
    wrappedCDocument.current = null;
    if (cDocument === null) {
      if (version == null) version = "1.0";
      cDocument = Nokogiri.LibXml2!.xmlNewDoc(version);
    }
    if (typeof cDocument === "number") {
      super(Nokogiri.LibXml2!.createNode(cDocument));
      this._doc = Nokogiri.LibXml2!.XmlDocument.getInstance(cDocument);
    } else {
      super(cDocument);
      this._doc = cDocument;
    }
    this.document = this;
  }

  get version(): string | null {
    nokoXmlDocumentUnwrap(this);
    if (isParse5Node(this._node)) return null;

    return Nokogiri.LibXml2!.XmlDocStruct.version(this.pointerId) || null;
  }

  static parse(
    stringOrIo: string | Readable | Pathname | null,
    url:
      | string
      | null
      | { url?: string | null; encoding?: string | null; options?: ParseOptions | number } = null,
    encoding: string | null = null,
    options: ParseOptions | number = ParseOptions.DEFAULT_XML,
    block?: (options: ParseOptions) => void,
  ): Document {
    if (url !== null && typeof url === "object") {
      ({ url = null, encoding = encoding, options = options } = url);
    }
    if (typeof options === "number") options = new ParseOptions(options);
    if (block !== undefined) block(options);

    url ??= rbObjRespondTo(stringOrIo, "path")
      ? (stringOrIo as unknown as { path(): string | null }).path()
      : null;

    if (Document.isEmptyDoc(stringOrIo)) {
      if (options.isStrict()) {
        throw new SyntaxError("Empty document");
      } else {
        const doc = new this();
        if (encoding !== null) doc.encoding = encoding;
        return doc;
      }
    }

    let doc: Document;
    if (typeof stringOrIo === "object" && stringOrIo !== null && "read" in stringOrIo) {
      if (stringOrIo instanceof Pathname) {
        const file = stringOrIo.expandPath().open();
        stringOrIo = file as unknown as Readable;
        url ??= file.path();
      }

      doc = this.readIo(stringOrIo, url, encoding, options.toI());
    } else {
      doc = this.readMemory(stringOrIo as string, url, encoding, options.toI());
    }

    if (options.isXinclude()) doc.doXinclude(options, { safeCopy: false });

    return doc;
  }

  /** @internal */
  private static isEmptyDoc(stringOrIo: string | Readable | Pathname | null): boolean {
    return (
      stringOrIo == null ||
      (typeof stringOrIo === "string"
        ? stringOrIo === ""
        : stringOrIo.isEmpty !== undefined && stringOrIo.isEmpty()) ||
      (typeof stringOrIo === "object" &&
        "isEof" in stringOrIo &&
        stringOrIo.isEof !== undefined &&
        stringOrIo.isEof())
    );
  }

  static readIo(
    io: Readable,
    url: string | null,
    encoding: string | null,
    options: number,
  ): Document {
    const libxml = Nokogiri.LibXml2!;
    const handlerState = { userData: 0, handler: 0 };
    const rbErrors: SyntaxError[] = [];

    nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrors, nokoErrorArrayPusher);

    const cUrl = url == null ? null : stringValueCStr(url);
    const cEnc = encoding == null ? null : stringValueCStr(encoding);
    nokoIoReadResetException();
    const cDocument = libxml.xmlReadIO(...nokoIoCallbacks(io), cUrl, cEnc, options);
    const rbIoReadException = nokoIoReadTakeException();

    nokoStructuredErrorFuncRestore(handlerState);

    if (rbIoReadException !== null) {
      libxml.xmlFreeDoc(cDocument);
      nokoIoReadRaiseException(rbIoReadException);
    }

    if (!cDocument) {
      const exception = SyntaxError.aggregate(rbErrors);
      if (exception !== null) {
        throw exception;
      } else {
        throw new RuntimeError("Could not parse document");
      }
    }

    const document = nokoXmlDocumentWrap(this, cDocument);
    document.errors = rbErrors;
    return document;
  }

  static readMemory(
    string: string | Uint8Array,
    url: string | null,
    encoding: string | null,
    options: number,
  ): Document {
    const libxml = Nokogiri.LibXml2!;
    const ctxt = libxml.xmlNewParserCtxt();
    const errIndex = libxml.error.storage.allocate([]);
    let cDocument: number;
    let rbErrors: SyntaxError[];
    try {
      libxml.xmlCtxtSetErrorHandler(ctxt, libxml.error.errorCollector, errIndex);
      cDocument =
        string instanceof Uint8Array
          ? libxml.xmlReadMemory(ctxt, string, url, encoding, options)
          : libxml.xmlReadString(ctxt, String(string), url, encoding, options);
      rbErrors = libxml.error.storage
        .get(errIndex)
        .map(({ message, level, line, col: column }) =>
          Object.assign(new SyntaxError(message), { level, line, column }),
        );
    } finally {
      libxml.error.storage.free(errIndex);
      libxml.xmlFreeParserCtxt(ctxt);
    }

    if (!cDocument) {
      const exception = SyntaxError.aggregate(rbErrors);
      if (exception !== null) {
        throw exception;
      } else {
        throw new RuntimeError("Could not parse document");
      }
    }

    const document = nokoXmlDocumentWrap(this, cDocument);
    document.errors = rbErrors;
    return document;
  }

  get root(): Node | null {
    nokoXmlDocumentUnwrap(this);
    const root = isParse5Node(this._node)
      ? Parse5.docGetRootElement(this._doc as Parse5Document)
      : Nokogiri.LibXml2!.xmlDocGetRootElement(this.pointerId);
    if (!root) return null;
    return nokoXmlNodeWrap(null, root, this);
  }

  set root(rbNewRoot: Node | null) {
    nokoXmlDocumentUnwrap(this);
    const cDocument = this.pointerId;
    let cNewRoot = 0;

    if (rbNewRoot != null) {
      if (!(rbNewRoot instanceof Node)) {
        throw new ArgumentError(
          `expected Nokogiri::XML::Node but received ${rbObjClassname(rbNewRoot)}`,
        );
      }

      if (isParse5Node(rbNewRoot._node) !== isParse5Node(this._node)) {
        throw new ArgumentError("cannot copy a root between a parse5 tree and a libxml2 tree");
      }

      cNewRoot = rbNewRoot.pointerId;

      if (rbNewRoot.type !== Node.ELEMENT_NODE) {
        throw new TypeError("root must be a Nokogiri::XML::Element");
      }
    }

    if (isParse5Node(this._node)) {
      Parse5.docSetRootElement.call(this, rbNewRoot);
      return;
    }

    const libxml = Nokogiri.LibXml2!;
    const cCurrentRoot = libxml.xmlDocGetRootElement(cDocument);
    if (cCurrentRoot) {
      libxml.xmlUnlinkNode(cCurrentRoot);
      nokoXmlDocumentPinNode(cCurrentRoot, this);
    }

    if (cNewRoot && libxml.XmlTreeCommonStruct.doc(cNewRoot) !== cDocument) {
      cNewRoot = libxml.xmlDocCopyNode(cNewRoot, cDocument, 1);
      if (!cNewRoot) {
        throw new RuntimeError("Could not reparent node (xmlDocCopyNode)");
      }
    }

    libxml.xmlDocSetRootElement(cDocument, cNewRoot);
  }

  canonicalize(
    rbMode: number | null = null,
    rbNamespaces: string[] | null = null,
    rbCommentsP: boolean | null = null,
    block?: C14nBlock,
  ): string {
    if (isParse5Node(this._node)) return Parse5.c14nExecute();
    const libxml = Nokogiri.LibXml2!;
    let cMode = 0;
    let cNamespaces = 0;
    let cCallbackWrapper = 0;
    let rbCallback = 0;

    if (rbMode != null) {
      if (!Number.isInteger(rbMode)) {
        throw new TypeError(`wrong argument type ${rbBuiltinClassName(rbMode)} (expected Integer)`);
      }
      cMode = rbMode;
    }
    if (rbNamespaces != null) {
      if (!Array.isArray(rbNamespaces)) {
        throw new TypeError(
          `wrong argument type ${rbBuiltinClassName(rbNamespaces)} (expected Array)`,
        );
      }
      if (cMode === XML.XML_C14N_1_0 || cMode === XML.XML_C14N_1_1) {
        throw new RuntimeError("This canonicalizer does not support this operation");
      }

      cNamespaces = libxml.allocCStringArray(rbNamespaces.map((entry) => stringValue(entry)));
    }

    const cDoc = this.pointerId;

    const rbIo = new libxml.XmlStringOutputBufferHandler();
    const cObuf = libxml.xmlOutputBufferCreateIO(rbIo);

    if (block !== undefined) {
      cCallbackWrapper = cBlockCaller ??= libxml.addFunction(blockCaller, "iiii");
      rbCallback = ++c14nBlockIndex;
      c14nBlocks.set(rbCallback, [block, this]);
    }

    let ret: number;
    try {
      ret = libxml.xmlC14NExecute(
        cDoc,
        cCallbackWrapper,
        rbCallback,
        cMode,
        cNamespaces,
        rbCommentsP != null && rbCommentsP !== false ? 1 : 0,
        cObuf,
      );
    } finally {
      if (cNamespaces) libxml.free(cNamespaces);
      libxml.xmlOutputBufferClose(cObuf);
      c14nBlocks.delete(rbCallback);
    }

    if (ret < 0) {
      throw new RuntimeError("canonicalization failed");
    }

    return rbIo.result;
  }

  removeNamespacesBang(): this {
    nokoXmlDocumentUnwrap(this);
    if (isParse5Node(this._node)) return Parse5.removeNamespaces();

    recursivelyRemoveNamespacesFromNode(this.pointerId, this);
    return this;
  }

  /**
   * @missingRailsCall noko__structured_error_func_save_and_set — CONVERGEABLE nokogiri-create-entity-structured-error-func
   * @missingRailsCall noko__structured_error_func_restore — CONVERGEABLE nokogiri-create-entity-structured-error-func
   */
  createEntity(
    rbName: string | null,
    rbType: number | null = null,
    rbExtId: string | null = null,
    rbSysId: string | null = null,
    rbContent: string | null = null,
  ): EntityDecl {
    nokoXmlDocumentUnwrap(this);
    if (isParse5Node(this._node)) return Parse5.addDocEntity();

    const rbErrors: SyntaxError[] = [];

    const cEntity = Nokogiri.LibXml2!.xmlAddDocEntity(
      this.pointerId,
      rbName == null ? null : stringValueCStr(rbName),
      rbType ?? XML.EntityDecl.INTERNAL_GENERAL,
      rbExtId == null ? null : stringValueCStr(rbExtId),
      rbSysId == null ? null : stringValueCStr(rbSysId),
      rbContent == null ? null : stringValueCStr(rbContent),
    );

    if (!cEntity) {
      const exception = SyntaxError.aggregate(rbErrors);
      if (exception !== null) {
        throw exception;
      } else {
        throw new RuntimeError("Could not create entity");
      }
    }

    return nokoXmlNodeWrap(XML.EntityDecl, cEntity, this) as EntityDecl;
  }

  override dup(level = 1): this {
    const copy = this._undecorate(rbObjDup(this));
    return copy.initializeCopyWithArgs(this, level);
  }

  override clone(level = 1): this {
    const copy = rbObjClone(this);
    return copy.initializeCopyWithArgs(this, level);
  }

  /** @internal */
  protected override initializeCopyWithArgs(rbOther: Document, rbLevel: number): this {
    nokoXmlDocumentUnwrap(rbOther);
    const cSelf = isParse5Node(rbOther._node)
      ? Parse5.copyDoc(rbOther._doc as Parse5Document, rbLevel)
      : Nokogiri.LibXml2!.xmlCopyDoc(rbOther.pointerId, rbLevel);

    if (!cSelf) return null!;

    if (typeof cSelf === "number") {
      Nokogiri.LibXml2!.setValue(cSelf + 4, rbOther.type, "i32");
      Object.assign(this, { _node: Nokogiri.LibXml2!.createNode(cSelf) });
      this._doc = Nokogiri.LibXml2!.XmlDocument.getInstance(cSelf);
    } else {
      Object.assign(this, { _node: cSelf });
      this._doc = cSelf;
    }
    this.document = this;

    return this;
  }

  createElement(
    name: string,
    ...contentsOrAttrs: (string | Record<string, unknown> | ((node: Node) => void))[]
  ): Node {
    const block = rbBlockGivenP(contentsOrAttrs.at(-1))
      ? (contentsOrAttrs.pop() as (node: Node) => void)
      : undefined;
    const elm = new Element(name, this, block);
    for (const arg of contentsOrAttrs) {
      if (arg !== null && typeof arg === "object") {
        for (const [k, v] of Object.entries(arg)) {
          const key = String(k);
          const match = Document.NCNAME_RE.exec(key);
          if (match) {
            const nsName = match[1] ?? null;
            elm.addNamespaceDefinition(nsName, v as string);
          } else {
            elm.set(String(k), String(v));
          }
        }
      } else {
        elm.content = arg;
      }
    }
    const ns = elm.namespaceDefinitions.find((n) => n.prefix == null || n.prefix === "");
    if (ns !== undefined) {
      elm.namespace = ns;
    }
    return elm;
  }

  createTextNode(string: unknown, block?: (node: Node) => void): Node {
    return new Text(String(string ?? ""), this, block);
  }

  /** @inventedArm isParse5Node — CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
  createCdata(string: unknown, block?: (node: Node) => void): Node {
    const libxml = Nokogiri.LibXml2!;
    const node = new CDATA(
      isParse5Node(this._node)
        ? Parse5.newCDataBlock(String(string))
        : libxml.createNode(libxml.xmlNewCDataBlock(this.pointerId, String(string))),
      this,
    );
    if (block) block(node);
    return node;
  }

  createComment(string: unknown, block?: (node: Node) => void): Node {
    const libxml = Nokogiri.LibXml2!;
    const node = new Comment(
      isParse5Node(this._node)
        ? Parse5.newDocComment(String(string))
        : libxml.createNode(libxml.xmlNewDocComment(this.pointerId, String(string))),
      this,
    );
    if (block) block(node);
    return node;
  }

  override get name(): string {
    return "document";
  }

  collectNamespaces(): Record<string, string> {
    const hash: Record<string, string> = {};
    this.xpath("//namespace::*").each((ns) => {
      const { prefix, href } = ns as unknown as Namespace;
      if (prefix !== "xml") hash[["xmlns", prefix].filter((x) => x != null).join(":")] = href;
    });
    return hash;
  }

  decorators(key: unknown): object[] {
    this._decorators ??= new Map();
    if (!this._decorators.has(key)) this._decorators.set(key, []);
    return this._decorators.get(key)!;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   * @perf 1.4x — PERMANENT
   */
  _undecorate<T extends object>(node: T): T {
    let proto = Object.getPrototypeOf(node) as object;
    if (!singletonMods.has(proto)) return node;
    while (singletonMods.has(proto)) proto = Object.getPrototypeOf(proto) as object;
    return Object.setPrototypeOf(node, proto) as T;
  }

  /** @perf 1.5x — PERMANENT */
  decorate(node: object): void {
    if (this._decorators == null) return;

    for (const [klass, list] of this._decorators) {
      if (!(node instanceof (klass as typeof Node))) continue;

      for (const mod of list) {
        const singleton = Object.getPrototypeOf(node) as object;
        const obj = Object.hasOwn(singleton, FL_SINGLETON) ? singleton : node;
        const superclass = Object.getPrototypeOf(obj) as object;
        let o = superclass;
        while (singletonMods.has(o) && singletonMods.get(o) !== mod) {
          o = Object.getPrototypeOf(o) as object;
        }
        if (singletonMods.has(o)) continue;

        let protos = singletonProtos.get(superclass);
        if (protos === undefined) singletonProtos.set(superclass, (protos = new WeakMap()));
        let proto = protos.get(mod);
        if (proto === undefined) {
          proto = Object.create(superclass) as object;
          for (const [name, value] of Object.entries(mod)) {
            if (typeof value !== "function") continue;
            Object.defineProperty(proto, name, { value, writable: true, configurable: true });
          }
          singletonMods.set(proto, mod);
          protos.set(mod, proto);
        }
        Object.setPrototypeOf(obj, proto);
      }
    }
  }

  override addChild(nodeOrTags: unknown): Node | NodeSet {
    const root = this.root;
    if (
      root &&
      root.name !== "nokogiri_text_wrapper" &&
      !(
        nodeOrTags instanceof Node &&
        (nodeOrTags.isComment() || nodeOrTags.isProcessingInstruction())
      )
    ) {
      throw new RuntimeError("A document may not have multiple root nodes.");
    }

    const coerced = this.coerce(nodeOrTags);
    if (coerced instanceof NodeSet) {
      if (coerced.size > 1) throw new RuntimeError("A document may not have multiple root nodes.");

      return super.addChild(coerced.first());
    } else {
      return super.addChild(coerced);
    }
  }

  override append(nodeOrTags: unknown): Node | NodeSet {
    return this.addChild(nodeOrTags);
  }

  fragment(tags: string | null = null): DocumentFragment {
    return new XML.DocumentFragment(this, tags, this.root);
  }

  xpathDoctype(): XPathVisitor["doctype"] {
    return XPathVisitor.DoctypeConfig.XML;
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["name", "children"];
  }

  dispose(): void {
    if (this._doc !== null) {
      const doc = this.pointerId;
      const nodeHash = unlinkedNodes.get(this);
      nodeHash?.forEach((node) => deallocNodeI2(node, node, doc));
      unlinkedNodes.delete(this);
    }
    if (!isParse5Node(this._node)) (this._doc as LibXmlDocument | null)?.dispose();
    this._doc = null;
    nodeCaches.delete(this);
  }

  /** @noRailsEquivalent PERMANENT */
  [Symbol.dispose](): void {
    this.dispose();
  }
}

rbModUndefMethod(
  Document,
  "parent",
  "namespace",
  "addNamespaceDefinition",
  "attributes",
  "namespaceDefinitions",
);

include(Document, Searchable);
XML.Document = Document;

/** @internal */
function recursivelyRemoveNamespacesFromNode(node: number, rbDocument: Document): void {
  const libxml = Nokogiri.LibXml2!;
  const { XmlNodeStruct, XmlNsStruct } = libxml;
  const type = XmlNodeStruct.type(node);

  libxml.xmlSetNs(node, 0);

  for (let child = XmlNodeStruct.children(node); child; child = XmlNodeStruct.next(child)) {
    recursivelyRemoveNamespacesFromNode(child, rbDocument);
  }

  if (
    (type === Node.ELEMENT_NODE || type === Node.XINCLUDE_START || type === Node.XINCLUDE_END) &&
    XmlNodeStruct.nsDef(node)
  ) {
    let curr = XmlNodeStruct.nsDef(node);
    while (curr) {
      nokoXmlDocumentPinNamespace(curr, rbDocument);
      curr = XmlNsStruct.next(curr);
    }
    XmlNodeStruct.setNsDef(node, 0);
  }

  if (type === Node.ELEMENT_NODE && XmlNodeStruct.properties(node)) {
    let property = XmlNodeStruct.properties(node);
    while (property) {
      if (XmlNodeStruct.namespace(property)) XmlNodeStruct.setNamespace(property, 0);
      property = XmlNodeStruct.next(property);
    }
  }
}

type C14nBlock = (node: Node | Namespace, parent: Node | null) => unknown;

/** @internal */
function deallocNodeI2(key: number, node: number, doc: number): void {
  const libxml = Nokogiri.LibXml2!;
  switch (libxml.XmlTreeCommonStruct.type(node)) {
    case Node.ATTRIBUTE_NODE:
      libxml.xmlFreePropList(node);
      break;
    case Node.NAMESPACE_DECL:
      libxml.xmlFreeNs(node);
      break;
    case Node.DTD_NODE:
      libxml.xmlFreeDtd(node);
      break;
    default:
      if (!libxml.XmlTreeCommonStruct.parent(node)) {
        libxml.XmlTreeCommonStruct.setNext(node, 0);
        libxml.XmlTreeCommonStruct.setPrev(node, 0);
        libxml.xmlAddChild(doc, node);
      }
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const c14nBlocks = new Map<number, [C14nBlock, Document]>();
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
let c14nBlockIndex = 0;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
let cBlockCaller: number | null = null;

/** @internal */
function blockCaller(ctx: number, cNode: number, cParentNode: number): number {
  const libxml = Nokogiri.LibXml2!;
  const [block, document] = c14nBlocks.get(ctx)!;
  let rbNode: Node | Namespace;

  if (libxml.XmlTreeCommonStruct.type(cNode) === Node.NAMESPACE_DECL) {
    rbNode = nokoXmlNamespaceWrap(cNode, document);
  } else {
    rbNode = nokoXmlNodeWrap(null, cNode, document);
  }
  const rbParentNode = cParentNode ? nokoXmlNodeWrap(null, cParentNode, document) : null;

  const ret = block(rbNode, rbParentNode);

  return ret === false || ret == null ? 0 : 1;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const wrappedCDocument: { current: number | Parse5Document | null } = { current: null };

/** @internal */
export function nokoXmlDocumentWrap<T extends Document>(
  klass: new (...args: never[]) => T,
  cDocument: number | Parse5Document,
): T {
  wrappedCDocument.current = cDocument;
  try {
    return new klass();
  } finally {
    wrappedCDocument.current = null;
  }
}

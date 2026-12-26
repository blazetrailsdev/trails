import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Encoding } from "@blazetrails/ruby-compat/encoding";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { rbConstWarnIfDeprecated, rbModDeprecateConstant } from "@blazetrails/ruby-compat/variable";

import { ClassResolver } from "../../class-resolver.js";
import { SAX, Nokogiri } from "../../namespaces.js";
import { saxStates, type Readable } from "../../readable.js";
import { Document } from "./document.js";
import type { ParserContext } from "./parser-context.js";

const ENCODINGS: Record<string, number> = {
  NONE: 0,
  "UTF-8": 1,
  UTF16LE: 2,
  UTF16BE: 3,
  UCS4LE: 4,
  UCS4BE: 5,
  EBCDIC: 6,
  "UCS4-2143": 7,
  "UCS4-3412": 8,
  UCS2: 9,
  "ISO-8859-1": 10,
  "ISO-8859-2": 11,
  "ISO-8859-3": 12,
  "ISO-8859-4": 13,
  "ISO-8859-5": 14,
  "ISO-8859-6": 15,
  "ISO-8859-7": 16,
  "ISO-8859-8": 17,
  "ISO-8859-9": 18,
  "ISO-2022-JP": 19,
  "SHIFT-JIS": 20,
  "EUC-JP": 21,
  ASCII: 22,
};

export interface Parser {
  relatedClass(className: string): unknown;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function entityFiles(
  ctx: ParserContext,
  file: () => Promise<ParserContext>,
): Promise<string[]> {
  if (!ctx.replaceEntities) return [];
  return Nokogiri.LibXml2!.localInputFiles(async () => {
    const probe = await file();
    probe.replaceEntities = true;
    probe.recovery = ctx.recovery;
    return () => probe.parseWith(new Parser());
  });
}

export class Parser {
  static readonly Attribute = class Attribute extends Struct.new(
    "localname",
    "prefix",
    "uri",
    "value",
  ) {
    declare localname: string;
    declare prefix: string | null;
    declare uri: string | null;
    declare value: string;
  };
  static get ENCODINGS(): Record<string, number> {
    rbConstWarnIfDeprecated(Parser, "ENCODINGS");
    return ENCODINGS;
  }
  static readonly REVERSE_ENCODINGS: Record<number, string> = Object.fromEntries(
    Object.entries(ENCODINGS).map(([name, id]) => [id, name]),
  );

  document: Document;
  encoding: Encoding | string | number | null;
  /** @internal */
  protected _warned: boolean;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _handler: number;

  constructor(doc: Document = new Document(), encoding: Parser["encoding"] = null) {
    this.encoding = encoding;
    this.document = doc;
    this._warned = false;

    this._handler = nokoXmlSaxParserAllocate(this);
    this.initializeNative();
  }

  parse(input: string | Uint8Array | Readable, block?: (ctx: ParserContext) => void): null {
    if (rbObjRespondTo(input, "read") && rbObjRespondTo(input, "close")) {
      return this.parseIo(input as Readable, undefined, block);
    } else {
      return this.parseMemory(input as string, undefined, block);
    }
  }

  parseIo(io: Readable, encoding = this.encoding, block?: (ctx: ParserContext) => void): null {
    const ctx = (this.relatedClass("ParserContext") as typeof ParserContext).io(io, encoding);
    if (block) block(ctx);
    return ctx.parseWith(this);
  }

  parseMemory(
    input: string | Uint8Array,
    encoding = this.encoding,
    block?: (ctx: ParserContext) => void,
  ): null {
    const ctx = (this.relatedClass("ParserContext") as typeof ParserContext).memory(
      input,
      encoding,
    );
    if (block) block(ctx);
    return ctx.parseWith(this);
  }

  async parseFile(
    filename: string,
    encoding = this.encoding,
    block?: (ctx: ParserContext) => void,
  ): Promise<null> {
    if (filename == null) throw new ArgumentError("no filename provided");
    if (!(await File.isExistAsync(filename))) throw new Errno.ENOENT();
    if (await File.isDirectoryAsync(filename)) throw new Errno.EISDIR();

    const klass = this.relatedClass("ParserContext") as typeof ParserContext;
    const ctx = await klass.file(filename, encoding);
    if (block) block(ctx);
    const entities = await entityFiles(ctx, () => klass.file(filename, encoding));
    return Nokogiri.LibXml2!.preloadInputFile(() => ctx.parseWith(this), ...entities);
  }

  /** @internal */
  protected initializeNative(): void {
    const libxml = Nokogiri.LibXml2!;

    cHandler ??= {
      startDocument: nokoXmlSaxParserCallback("vi", nokoXmlSaxParserStartDocumentCallback),
      endDocument: nokoXmlSaxParserCallback("vi", nokoXmlSaxParserEndDocumentCallback),
      startElement: nokoXmlSaxParserCallback("viii", nokoXmlSaxParserStartElementCallback),
      endElement: nokoXmlSaxParserCallback("vii", nokoXmlSaxParserEndElementCallback),
      startElementNs: nokoXmlSaxParserCallback(
        "viiiiiiiii",
        nokoXmlSaxParserStartElementNsCallback,
      ),
      endElementNs: nokoXmlSaxParserCallback("viiii", nokoXmlSaxParserEndElementNsCallback),
      characters: nokoXmlSaxParserCallback("viii", nokoXmlSaxParserCharactersCallback),
      comment: nokoXmlSaxParserCallback("vii", nokoXmlSaxParserCommentCallback),
      warning: nokoXmlSaxParserCallback("viii", nokoXmlSaxParserWarningCallback),
      error: nokoXmlSaxParserCallback("viii", nokoXmlSaxParserErrorCallback),
      cdataBlock: nokoXmlSaxParserCallback("viii", nokoXmlSaxParserCdataBlockCallback),
      processingInstruction: nokoXmlSaxParserCallback(
        "viii",
        nokoXmlSaxParserProcessingInstructionCallback,
      ),
      reference: nokoXmlSaxParserCallback("vii", nokoXmlSaxParserReferenceCallback),
      getEntity: libxml.addFunction(libxml.xmlSAX2GetEntity, "iii"),
      internalSubset: libxml.addFunction(libxml.xmlSAX2InternalSubset, "viiii"),
      externalSubset: libxml.addFunction(libxml.xmlSAX2ExternalSubset, "viiii"),
      isStandalone: libxml.addFunction(libxml.xmlSAX2IsStandalone, "ii"),
      hasInternalSubset: libxml.addFunction(libxml.xmlSAX2HasInternalSubset, "ii"),
      hasExternalSubset: libxml.addFunction(libxml.xmlSAX2HasExternalSubset, "ii"),
      resolveEntity: libxml.addFunction(libxml.xmlSAX2ResolveEntity, "iiii"),
      getParameterEntity: libxml.addFunction(libxml.xmlSAX2GetParameterEntity, "iii"),
      entityDecl: libxml.addFunction(libxml.xmlSAX2EntityDecl, "viiiiii"),
      unparsedEntityDecl: libxml.addFunction(libxml.xmlSAX2UnparsedEntityDecl, "viiiii"),
      initialized: XML_SAX2_MAGIC,
    };

    for (const [field, value] of Object.entries(cHandler)) {
      libxml.XmlSAXHandlerStruct.set(this._handler, field, value);
    }
  }
}

const XML_SAX2_MAGIC = 0xdeedbeaf;

let cHandler: Record<string, number> | null = null;

const handlers = new FinalizationRegistry<number>((handler) => Nokogiri.LibXml2!.free(handler));

/** @internal */
function nokoXmlSaxParserAllocate(self: Parser): number {
  const libxml = Nokogiri.LibXml2!;
  const handler = libxml.malloc(libxml.XmlSAXHandlerStruct.size);
  libxml.heapU8().fill(0, handler, handler + libxml.XmlSAXHandlerStruct.size);
  handlers.register(self, handler);
  return handler;
}

/** @internal */
function rbstrOrQnil(str: number): string | null {
  return str ? Nokogiri.LibXml2!.UTF8ToString(str) : null;
}

type Callback = (doc: Document, ctxt: number, ...args: number[]) => void;

/** @internal */
const nokoXmlSaxParserStartDocumentCallback: Callback = (doc, ctxt) => {
  const libxml = Nokogiri.LibXml2!;
  const { XmlParserCtxtStruct, XmlParserInputStruct } = libxml;

  libxml.xmlSAX2StartDocument(ctxt);

  const cStandalone = XmlParserCtxtStruct.standalone(ctxt);
  if (cStandalone !== -1) {
    const input = XmlParserCtxtStruct.input(ctxt);
    const encoding =
      rbstrOrQnil(XmlParserCtxtStruct.encoding(ctxt)) ??
      (input ? rbstrOrQnil(XmlParserInputStruct.encoding(input)) : null);
    const version = rbstrOrQnil(XmlParserCtxtStruct.version(ctxt));
    let standalone: string | null = null;
    switch (cStandalone) {
      case 0:
        standalone = "no";
        break;
      case 1:
        standalone = "yes";
        break;
    }

    doc.xmldecl(version, encoding, standalone);
  }

  doc.startDocument();
};

/** @internal */
const nokoXmlSaxParserEndDocumentCallback: Callback = (doc) => {
  doc.endDocument();
};

/** @internal */
const nokoXmlSaxParserStartElementCallback: Callback = (doc, _ctxt, name, atts) => {
  const { getValue, UTF8ToString } = Nokogiri.LibXml2!;
  const attributes: [string, string | null][] = [];
  if (atts) {
    for (let i = 0; getValue(atts + 4 * i, "*"); i += 2) {
      attributes.push([
        UTF8ToString(getValue(atts + 4 * i, "*")),
        rbstrOrQnil(getValue(atts + 4 * (i + 1), "*")),
      ]);
    }
  }
  doc.startElement(UTF8ToString(name), attributes);
};

/** @internal */
const nokoXmlSaxParserEndElementCallback: Callback = (doc, _ctxt, name) => {
  doc.endElement(Nokogiri.LibXml2!.UTF8ToString(name));
};

/** @internal */
const nokoXmlSaxParserStartElementNsCallback: Callback = (
  doc,
  _ctxt,
  localname,
  prefix,
  uri,
  nbNamespaces,
  namespaces,
  nbAttributes,
  _nbDefaulted,
  attributes,
) => {
  const { getValue, UTF8ToString } = Nokogiri.LibXml2!;
  const attributeAry = xmlSaxParserMarshalAttributes(nbAttributes, attributes);
  const nsList: [string | null, string | null][] = [];
  if (namespaces) {
    for (let i = 0; i < nbNamespaces * 2; i += 2) {
      nsList.push([
        rbstrOrQnil(getValue(namespaces + 4 * i, "*")),
        rbstrOrQnil(getValue(namespaces + 4 * (i + 1), "*")),
      ]);
    }
  }
  doc.startElementNamespace(
    UTF8ToString(localname),
    attributeAry,
    rbstrOrQnil(prefix),
    rbstrOrQnil(uri),
    nsList,
  );
};

/** @internal */
const nokoXmlSaxParserEndElementNsCallback: Callback = (doc, _ctxt, localname, prefix, uri) => {
  doc.endElementNamespace(
    Nokogiri.LibXml2!.UTF8ToString(localname),
    rbstrOrQnil(prefix),
    rbstrOrQnil(uri),
  );
};

/** @internal */
const nokoXmlSaxParserCharactersCallback: Callback = (doc, _ctxt, ch, len) => {
  doc.characters(Nokogiri.LibXml2!.UTF8ToString(ch, len));
};

/** @internal */
const nokoXmlSaxParserCommentCallback: Callback = (doc, _ctxt, value) => {
  doc.comment(Nokogiri.LibXml2!.UTF8ToString(value));
};

/** @internal */
const nokoXmlSaxParserWarningCallback: Callback = (doc, _ctxt, msg, args) => {
  doc.warning(rbVsprintf(msg, args));
};

/** @internal */
const nokoXmlSaxParserErrorCallback: Callback = (doc, _ctxt, msg, args) => {
  doc.error(rbVsprintf(msg, args));
};

/** @internal */
const nokoXmlSaxParserCdataBlockCallback: Callback = (doc, _ctxt, value, len) => {
  doc.cdataBlock(Nokogiri.LibXml2!.UTF8ToString(value, len));
};

/** @internal */
const nokoXmlSaxParserProcessingInstructionCallback: Callback = (doc, _ctxt, name, content) => {
  doc.processingInstruction(Nokogiri.LibXml2!.UTF8ToString(name), rbstrOrQnil(content));
};

/** @internal */
const nokoXmlSaxParserReferenceCallback: Callback = (doc, ctxt, name) => {
  const { UTF8ToString, XmlEntityStruct, XmlTreeCommonStruct, xmlSAX2GetEntity } =
    Nokogiri.LibXml2!;
  const entity = xmlSAX2GetEntity(ctxt, name);

  if (entity && XmlEntityStruct.content(entity)) {
    doc.reference(XmlTreeCommonStruct.name_(entity), UTF8ToString(XmlEntityStruct.content(entity)));
  } else {
    doc.reference(UTF8ToString(name), null);
  }
};

/** @internal */
function rbVsprintf(msg: number, args: number): string {
  const { getValue, UTF8ToString } = Nokogiri.LibXml2!;
  return UTF8ToString(msg).replaceAll("%s", () => {
    const str = UTF8ToString(getValue(args, "*"));
    args += 4;
    return str;
  });
}

type Attribute = InstanceType<typeof Parser.Attribute>;

/** @internal */
function xmlSaxParserMarshalAttributes(attributesLen: number, cAttributes: number): Attribute[] {
  const { getValue, UTF8ToString } = Nokogiri.LibXml2!;
  const rbArray: Attribute[] = [];
  if (cAttributes) {
    for (let i = 0; i < attributesLen * 5; i += 5) {
      const [localname, prefix, uri, value, end] = [0, 1, 2, 3, 4].map((j) =>
        getValue(cAttributes + 4 * (i + j), "*"),
      );
      rbArray.push(
        new Parser.Attribute(
          rbstrOrQnil(localname),
          rbstrOrQnil(prefix),
          rbstrOrQnil(uri),
          UTF8ToString(value, end - value),
        ),
      );
    }
  }
  return rbArray;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nokoXmlSaxParserCallback(sig: string, callback: Callback): number {
  const libxml = Nokogiri.LibXml2!;
  return libxml.addFunction((ctxt, ...args) => {
    const state = saxStates.get(ctxt)!;
    if (state.exception !== null) return;
    try {
      callback(state.rbSaxParser.document, ctxt, ...args);
    } catch (error) {
      state.exception = { error };
      libxml.XmlParserCtxtStruct.setDisableSAX(ctxt, 2);
    }
  }, sig);
}

include(Parser, ClassResolver);
rbModDeprecateConstant(Parser, "ENCODINGS");
SAX.Parser = Parser;

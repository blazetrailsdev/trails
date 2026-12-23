import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";

import { HTML4, Nokogiri } from "../../namespaces.js";
import { nokoXmlSaxParserProtect } from "../../readable.js";
import { ParseOptions } from "../../xml/parse-options.js";
import { Document } from "../../xml/sax/document.js";
import {
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  nokoXmlSyntaxErrorWrap,
} from "../../xml/syntax-error.js";
import { Parser } from "./parser.js";

const XML_CHAR_ENCODING_ERROR = -1;
const XML_CHAR_ENCODING_NONE = 0;

export class PushParser {
  document: Document;
  /** @internal */
  private readonly _encoding: string | null;
  /** @internal */
  private readonly _saxParser: Parser;
  /** @internal */
  private _ctxt!: number;

  constructor(
    doc: Document = new Document(),
    fileName: string | null = null,
    encoding: string | null = "UTF-8",
  ) {
    this.document = doc;
    this._encoding = encoding;
    this._saxParser = new Parser(doc, this._encoding);

    this.initializeNative(this._saxParser, fileName, encoding);
  }

  write(chunk: string | Uint8Array, lastChunk = false): this {
    return this.nativeWrite(chunk, lastChunk);
  }

  finish(): this {
    return this.write("", true);
  }

  /** @internal */
  private initializeNative(
    rbXmlSax: Parser,
    rbFilename: string | null,
    encoding: string | null,
  ): void {
    const libxml = Nokogiri.LibXml2!;
    let enc = XML_CHAR_ENCODING_NONE;
    const filename = rbFilename == null ? null : stringValueCStr(rbFilename);

    if (encoding != null) {
      enc = libxml.xmlParseCharEncoding(stringValueCStr(encoding));
      if (enc === XML_CHAR_ENCODING_ERROR) {
        throw new ArgumentError("Unsupported Encoding");
      }
    }

    const ctx = libxml.htmlCreatePushParserCtxt(rbXmlSax._handler, 0, filename, enc);
    if (!ctx) {
      throw new RuntimeError("Could not create a parser context");
    }

    libxml.XmlParserCtxtStruct.setUserData(ctx, ctx);
    this._ctxt = ctx;
    contexts.register(this, ctx);
  }

  /** @internal */
  private nativeWrite(rbChunk: string | Uint8Array, rbLastChunk: boolean): this {
    const libxml = Nokogiri.LibXml2!;
    const handlerState = { userData: 0, handler: 0 };

    nokoStructuredErrorFuncSaveAndSet(handlerState, null, null);

    let status: number;
    try {
      status = nokoXmlSaxParserProtect(this._ctxt, this._saxParser, (ctx) =>
        libxml.htmlParseChunk(ctx, rbChunk, rbLastChunk ? 1 : 0),
      );
    } finally {
      nokoStructuredErrorFuncRestore(handlerState);
    }

    if (status !== 0 && !(libxml.xmlCtxtGetOptions(this._ctxt) & ParseOptions.RECOVER)) {
      throw nokoXmlSyntaxErrorWrap(libxml.xmlCtxtGetLastError(this._ctxt));
    }

    return this;
  }
}

const contexts = new FinalizationRegistry<number>((ctx) => {
  const libxml = Nokogiri.LibXml2!;
  if (libxml.XmlParserCtxtStruct.myDoc(ctx)) {
    libxml.xmlFreeDoc(libxml.XmlParserCtxtStruct.myDoc(ctx));
  }
  libxml.xmlFreeParserCtxt(ctx);
});

HTML4.SAX.PushParser = PushParser;

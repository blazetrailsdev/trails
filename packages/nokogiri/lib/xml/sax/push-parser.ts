import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";

import { HTML4, Nokogiri, SAX } from "../../namespaces.js";
import { nokoXmlSaxParserProtect } from "../../readable.js";
import { ParseOptions } from "../parse-options.js";
import { nokoXmlSyntaxErrorWrap } from "../syntax-error.js";
import { Document } from "./document.js";
import { Parser } from "./parser.js";

export class PushParser {
  document: Document;
  /** @internal */
  protected _encoding: string | null;
  /** @internal */
  protected _saxParser!: Parser;
  /** @internal */
  protected _ctxt!: number;

  /** @inventedArm if — PERMANENT */
  constructor(
    doc: Document = new Document(),
    fileName: string | null = null,
    encoding: string | null = "UTF-8",
  ) {
    this.document = doc;
    this._encoding = encoding;
    if (this instanceof HTML4.SAX.PushParser) return;
    this._saxParser = new Parser(doc);

    this.initializeNative(this._saxParser, fileName);
  }

  write(chunk: string | Uint8Array | null, lastChunk = false): this {
    return this.nativeWrite(chunk, lastChunk);
  }

  finish(): this {
    return this.write("", true);
  }

  get options(): number {
    return Nokogiri.LibXml2!.xmlCtxtGetOptions(this._ctxt);
  }

  set options(options: number) {
    const error = Nokogiri.LibXml2!.xmlCtxtSetOptions(this._ctxt, options);
    if (error) {
      throw new RuntimeError(`Cannot set XML parser context options (${error.toString(16)})`);
    }
  }

  get replaceEntities(): boolean {
    return (Nokogiri.LibXml2!.xmlCtxtGetOptions(this._ctxt) & ParseOptions.NOENT) !== 0;
  }

  set replaceEntities(value: boolean) {
    const libxml = Nokogiri.LibXml2!;
    const ctxt = this._ctxt;
    let error: number;

    if (value) {
      error = libxml.xmlCtxtSetOptions(ctxt, libxml.xmlCtxtGetOptions(ctxt) | ParseOptions.NOENT);
    } else {
      error = libxml.xmlCtxtSetOptions(ctxt, libxml.xmlCtxtGetOptions(ctxt) & ~ParseOptions.NOENT);
    }

    if (error) {
      throw new RuntimeError(`failed to set parser context options (${error.toString(16)})`);
    }
  }

  /** @internal */
  protected initializeNative(xmlSax: Parser, filename: string | null, ..._rest: unknown[]): void {
    const libxml = Nokogiri.LibXml2!;
    const ctx = libxml.xmlCreatePushParserCtxt(
      xmlSax._handler,
      0,
      filename == null ? null : stringValueCStr(filename),
    );
    if (!ctx) {
      throw new RuntimeError("Could not create a parser context");
    }

    libxml.XmlParserCtxtStruct.setUserData(ctx, ctx);
    this._ctxt = ctx;
    contexts.register(this, ctx);
  }

  /** @internal */
  protected nativeWrite(chunk: string | Uint8Array | null, lastChunk: boolean): this {
    const libxml = Nokogiri.LibXml2!;

    libxml.xmlSetStructuredErrorFunc(0, 0);

    const status = nokoXmlSaxParserProtect(this._ctxt, this._saxParser, (ctx) =>
      libxml.xmlParseChunk(ctx, chunk ?? "", lastChunk ? 1 : 0),
    );
    if (status !== 0) {
      if (!(libxml.xmlCtxtGetOptions(this._ctxt) & ParseOptions.RECOVER)) {
        throw nokoXmlSyntaxErrorWrap(libxml.xmlCtxtGetLastError(this._ctxt));
      }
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

SAX.PushParser = PushParser;

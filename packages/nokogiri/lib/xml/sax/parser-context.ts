import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbBuiltinClassName, rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

import { SAX, Nokogiri } from "../../namespaces.js";
import { nokoIoCallbacks, nokoXmlSaxParserProtect, type Readable } from "../../readable.js";
import { ParseOptions } from "../parse-options.js";
import {
  nokoErrorArrayPusher,
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  SyntaxError,
} from "../syntax-error.js";
import { Parser } from "./parser.js";

export class ParserContext {
  /** @internal */
  protected readonly _ctxt!: number;

  constructor(input: string | Uint8Array | Readable, encoding: Parser["encoding"] = null) {
    if (["read", "close"].every((x) => rbObjRespondTo(input, x))) {
      return new.target.io(input as Readable, encoding);
    } else {
      return new.target.memory(input as string, encoding);
    }
  }

  static io(input: Readable, encoding: Parser["encoding"] = null): ParserContext {
    return this.nativeIo(input, this.resolveEncoding(encoding));
  }

  static memory(input: string | Uint8Array, encoding: Parser["encoding"] = null): ParserContext {
    return this.nativeMemory(input, this.resolveEncoding(encoding));
  }

  static async file(input: string, encoding: Parser["encoding"] = null): Promise<ParserContext> {
    return this.nativeFile(input, this.resolveEncoding(encoding));
  }

  /** @internal */
  private static resolveEncoding(encoding: Parser["encoding"]): Encoding | null {
    if (encoding instanceof Encoding) {
      return encoding;
    } else if (encoding == null) {
      return null;
    } else if (Number.isInteger(encoding)) {
      warn(
        "Passing an integer to Nokogiri::XML::SAX::ParserContext.io is deprecated. Use an Encoding object instead. This will become an error in a future release.",
        { uplevel: 2, category: ":deprecated" },
      );

      if (encoding === Parser.ENCODINGS["NONE"]) return null;

      encoding = Parser.REVERSE_ENCODINGS[encoding as number] ?? null;
      if (encoding === null)
        throw new ArgumentError(`Invalid libxml2 encoding id ${encoding ?? ""}`);
      return Encoding.find(encoding);
    } else if (typeof encoding === "string") {
      return Encoding.find(encoding);
    } else {
      throw new ArgumentError(`Cannot resolve ${rbInspect(encoding)} to an Encoding`);
    }
  }

  /** @internal */
  protected static nativeIo(rbIo: Readable, rbEncoding: Encoding | null): ParserContext {
    if (!rbObjRespondTo(rbIo, "read")) {
      throw new TypeError("argument expected to respond to :read");
    }

    if (rbEncoding !== null && !(rbEncoding instanceof Encoding)) {
      throw new TypeError("argument must be an Encoding object");
    }

    const libxml = Nokogiri.LibXml2!;
    const cContext = libxml.xmlCreateIOParserCtxt(0, 0, ...nokoIoCallbacks(rbIo), 0);
    if (!cContext) throw new RuntimeError("failed to create xml sax parser context");

    nokoXmlSaxParserContextSetEncoding(cContext, rbEncoding);

    if (libxml.XmlParserCtxtStruct.sax(cContext)) {
      libxml.free(libxml.XmlParserCtxtStruct.sax(cContext));
      libxml.XmlParserCtxtStruct.setSax(cContext, 0);
    }

    return nokoXmlSaxParserContextWrap(this, cContext);
  }

  /** @internal */
  protected static async nativeFile(
    rbPath: string,
    rbEncoding: Encoding | null,
  ): Promise<ParserContext> {
    if (rbEncoding !== null && !(rbEncoding instanceof Encoding)) {
      throw new TypeError("argument must be an Encoding object");
    }

    const libxml = Nokogiri.LibXml2!;
    const cContext = await libxml.preloadInputFile(
      () => libxml.xmlCreateFileParserCtxt(stringValueCStr(rbPath)),
      stringValueCStr(rbPath),
    );
    if (!cContext) throw new RuntimeError("failed to create xml sax parser context");

    nokoXmlSaxParserContextSetEncoding(cContext, rbEncoding);

    if (libxml.XmlParserCtxtStruct.sax(cContext)) {
      libxml.free(libxml.XmlParserCtxtStruct.sax(cContext));
      libxml.XmlParserCtxtStruct.setSax(cContext, 0);
    }

    return nokoXmlSaxParserContextWrap(this, cContext);
  }

  /** @internal */
  protected static nativeMemory(
    rbInput: string | Uint8Array,
    rbEncoding: Encoding | null,
  ): ParserContext {
    if (typeof rbInput !== "string" && !(rbInput instanceof Uint8Array)) {
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(rbInput)} (expected String)`);
    }
    if (rbInput.length === 0) throw new RuntimeError("input string cannot be empty");

    if (rbEncoding !== null && !(rbEncoding instanceof Encoding)) {
      throw new TypeError("argument must be an Encoding object");
    }

    const libxml = Nokogiri.LibXml2!;
    const cContext = libxml.xmlCreateMemoryParserCtxt(rbInput);
    if (!cContext) throw new RuntimeError("failed to create xml sax parser context");

    nokoXmlSaxParserContextSetEncoding(cContext, rbEncoding);

    if (libxml.XmlParserCtxtStruct.sax(cContext)) {
      libxml.free(libxml.XmlParserCtxtStruct.sax(cContext));
      libxml.XmlParserCtxtStruct.setSax(cContext, 0);
    }

    return nokoXmlSaxParserContextWrap(this, cContext);
  }

  parseWith(rbSaxParser: Parser): null {
    if (!(rbSaxParser instanceof Parser)) {
      throw new ArgumentError("argument must be a Nokogiri::XML::SAX::Parser");
    }

    const libxml = Nokogiri.LibXml2!;
    libxml.XmlParserCtxtStruct.setSax(this._ctxt, rbSaxParser._handler);
    libxml.XmlParserCtxtStruct.setUserData(this._ctxt, this._ctxt);

    libxml.xmlSetStructuredErrorFunc(0, 0);

    nokoXmlSaxParserProtect(this._ctxt, rbSaxParser, libxml.xmlParseDocument);

    return null;
  }

  get replaceEntities(): boolean {
    return (Nokogiri.LibXml2!.xmlCtxtGetOptions(this._ctxt) & ParseOptions.NOENT) !== 0;
  }

  set replaceEntities(rbValue: boolean) {
    const libxml = Nokogiri.LibXml2!;
    const ctxt = this._ctxt;
    let error: number;

    if (rbValue) {
      error = libxml.xmlCtxtSetOptions(ctxt, libxml.xmlCtxtGetOptions(ctxt) | ParseOptions.NOENT);
    } else {
      error = libxml.xmlCtxtSetOptions(ctxt, libxml.xmlCtxtGetOptions(ctxt) & ~ParseOptions.NOENT);
    }

    if (error) {
      throw new RuntimeError(`failed to set parser context options (${error.toString(16)})`);
    }
  }

  get recovery(): boolean {
    return (Nokogiri.LibXml2!.xmlCtxtGetOptions(this._ctxt) & ParseOptions.RECOVER) !== 0;
  }

  set recovery(rbValue: boolean) {
    const libxml = Nokogiri.LibXml2!;
    const ctxt = this._ctxt;
    let error: number;

    if (rbValue) {
      error = libxml.xmlCtxtSetOptions(ctxt, libxml.xmlCtxtGetOptions(ctxt) | ParseOptions.RECOVER);
    } else {
      error = libxml.xmlCtxtSetOptions(
        ctxt,
        libxml.xmlCtxtGetOptions(ctxt) & ~ParseOptions.RECOVER,
      );
    }

    if (error) {
      throw new RuntimeError(`failed to set parser context options (${error.toString(16)})`);
    }
  }

  get line(): number | null {
    const { XmlParserCtxtStruct, XmlParserInputStruct } = Nokogiri.LibXml2!;
    const io = XmlParserCtxtStruct.input(this._ctxt);
    if (io) return XmlParserInputStruct.line(io);

    return null;
  }

  get column(): number | null {
    const { XmlParserCtxtStruct, XmlParserInputStruct } = Nokogiri.LibXml2!;
    const io = XmlParserCtxtStruct.input(this._ctxt);
    if (io) return XmlParserInputStruct.col(io);

    return null;
  }
}

const contexts = new FinalizationRegistry<number>((ctxt) => {
  const libxml = Nokogiri.LibXml2!;
  const { XmlParserCtxtStruct } = libxml;
  XmlParserCtxtStruct.setSax(ctxt, 0);
  if (XmlParserCtxtStruct.myDoc(ctxt)) libxml.xmlFreeDoc(XmlParserCtxtStruct.myDoc(ctxt));
  libxml.xmlFreeParserCtxt(ctxt);
});

/** @internal */
export function nokoXmlSaxParserContextWrap(
  klass: { prototype: ParserContext },
  cContext: number,
): ParserContext {
  const rbContext = Object.assign(Object.create(klass.prototype) as ParserContext, {
    _ctxt: cContext,
  });
  contexts.register(rbContext, cContext);
  return rbContext;
}

/** @internal */
export function nokoXmlSaxParserContextSetEncoding(
  cContext: number,
  rbEncoding: Encoding | null,
): void {
  if (rbEncoding != null) {
    const libxml = Nokogiri.LibXml2!;
    const handlerState = { userData: 0, handler: 0 };
    const rbErrors: SyntaxError[] = [];

    nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrors, nokoErrorArrayPusher);

    const result = libxml.xmlSwitchEncodingName(cContext, rbEncoding.name);

    nokoStructuredErrorFuncRestore(handlerState);

    if (result !== 0) {
      libxml.xmlFreeParserCtxt(cContext);

      const exception = SyntaxError.aggregate(rbErrors);
      if (exception !== null) {
        throw exception;
      } else {
        throw new RuntimeError("could not set encoding");
      }
    }
  }
}

SAX.ParserContext = ParserContext;

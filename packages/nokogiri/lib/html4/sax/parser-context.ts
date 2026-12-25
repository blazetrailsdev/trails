import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbBuiltinClassName } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

import { HTML4, Nokogiri } from "../../namespaces.js";
import { nokoXmlSaxParserProtect } from "../../readable.js";
import {
  nokoXmlSaxParserContextSetEncoding,
  nokoXmlSaxParserContextWrap,
  ParserContext as XmlSaxParserContext,
} from "../../xml/sax/parser-context.js";
import { Parser } from "../../xml/sax/parser.js";

export class ParserContext extends XmlSaxParserContext {
  /** @internal */
  protected static override nativeMemory(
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
    const cContext = libxml.htmlCreateMemoryParserCtxt(rbInput);
    if (!cContext) throw new RuntimeError("failed to create xml sax parser context");

    nokoXmlSaxParserContextSetEncoding(cContext, rbEncoding);

    if (libxml.XmlParserCtxtStruct.sax(cContext)) {
      libxml.free(libxml.XmlParserCtxtStruct.sax(cContext));
      libxml.XmlParserCtxtStruct.setSax(cContext, 0);
    }

    return nokoXmlSaxParserContextWrap(this, cContext);
  }

  /** @internal */
  protected static override async nativeFile(
    rbFilename: string,
    rbEncoding: Encoding | null,
  ): Promise<ParserContext> {
    if (rbEncoding !== null && !(rbEncoding instanceof Encoding)) {
      throw new TypeError("argument must be an Encoding object");
    }

    const libxml = Nokogiri.LibXml2!;
    const cContext = await libxml.preloadInputFile(
      () => libxml.htmlCreateFileParserCtxt(stringValueCStr(rbFilename), null),
      stringValueCStr(rbFilename),
    );
    if (!cContext) throw new RuntimeError("failed to create xml sax parser context");

    nokoXmlSaxParserContextSetEncoding(cContext, rbEncoding);

    if (libxml.XmlParserCtxtStruct.sax(cContext)) {
      libxml.free(libxml.XmlParserCtxtStruct.sax(cContext));
      libxml.XmlParserCtxtStruct.setSax(cContext, 0);
    }

    return nokoXmlSaxParserContextWrap(this, cContext);
  }

  override parseWith(rbSaxParser: Parser): null {
    if (!(rbSaxParser instanceof Parser)) {
      throw new ArgumentError("argument must be a Nokogiri::XML::SAX::Parser");
    }

    const libxml = Nokogiri.LibXml2!;
    libxml.XmlParserCtxtStruct.setSax(this._ctxt, rbSaxParser._handler);
    libxml.XmlParserCtxtStruct.setUserData(this._ctxt, this._ctxt);

    libxml.xmlSetStructuredErrorFunc(0, 0);

    nokoXmlSaxParserProtect(this._ctxt, rbSaxParser, libxml.htmlParseDocument);

    return null;
  }
}

HTML4.SAX.ParserContext = ParserContext;

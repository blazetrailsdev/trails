import { Nokogiri } from "@blazetrails/nokogiri";
import type { XmlDocument } from "libxml2-wasm";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Context, type IO } from "./parser/context.js";
import { Document } from "./document.js";
import { rxmlRaise, structuredErrorFunc } from "./error.js";
import { Options } from "./parser/options.js";

export interface ParserOptions {
  baseUri?: string | null;
  encoding?: string | null;
  options?: number | null;
}

export class Parser {
  static get Context(): typeof Context {
    return Context;
  }

  static get Options(): typeof Options {
    return Options;
  }

  readonly context: Context;

  constructor(context: Context | null = null) {
    if (context == null) {
      throw new ArgumentError(
        "An instance of a XML::Parser::Context must be passed to XML::Parser.new",
      );
    }
    this.context = context;
  }

  static document(doc: Document | null): Parser {
    const context = Parser.Context.document(doc);
    return new this(context);
  }

  static async file(
    path: string | null,
    { baseUri = null, encoding = null, options = null }: ParserOptions = {},
  ): Promise<Parser> {
    const context = await Parser.Context.file(path);
    if (baseUri != null) context.baseUri = baseUri;
    if (encoding != null) context.encoding = encoding;
    if (options != null) context.options = options;
    return new this(context);
  }

  static io(
    io: IO,
    { baseUri = null, encoding = null, options = null }: ParserOptions = {},
  ): Parser {
    const context = Parser.Context.io(io);
    if (baseUri != null) context.baseUri = baseUri;
    if (encoding != null) context.encoding = encoding;
    if (options != null) context.options = options;
    return new this(context);
  }

  static string(
    string: string | null,
    { baseUri = null, encoding = null, options = null }: ParserOptions = {},
  ): Parser {
    const context = Parser.Context.string(string);
    if (baseUri != null) context.baseUri = baseUri;
    if (encoding != null) context.encoding = encoding;
    if (options != null) context.options = options;
    return new this(context);
  }

  /** @missingRailsCall recovery — CONVERGEABLE libxml-ruby-parse-recover */
  parse(): Document {
    const LibXml2 = Nokogiri.LibXml2!;
    const context = this.context;
    let xdoc: XmlDocument | null = null;
    if (context._source != null) {
      const xoptions = {
        url: context.baseUri ?? undefined,
        encoding: context.encoding ?? undefined,
        option: context.options ?? undefined,
      };
      try {
        xdoc =
          typeof context._source === "string"
            ? LibXml2.XmlDocument.fromString(context._source, xoptions)
            : LibXml2.XmlDocument.fromBuffer(context._source, xoptions);
        for (const xerror of xdoc.warnings) {
          context.lastError = xerror;
          structuredErrorFunc(xerror);
        }
      } catch (e) {
        if (!(e instanceof LibXml2.XmlParseError)) throw e;
        for (const xerror of e.details) {
          context.lastError = xerror;
          structuredErrorFunc(xerror);
        }
      }
    }

    if (xdoc == null) {
      rxmlRaise(context.lastError);
    }

    context.close();

    return new Document(xdoc);
  }
}

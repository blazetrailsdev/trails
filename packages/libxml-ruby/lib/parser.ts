import { Nokogiri } from "@blazetrails/nokogiri";
import type { XmlDocument } from "libxml2-wasm";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Context, type IO } from "./parser/context.js";
import { Document } from "./document.js";
import { Error } from "./error.js";

export interface ParserOptions {
  baseUri?: string | null;
  encoding?: string | null;
  options?: number | null;
}

export class Parser {
  static get Context(): typeof Context {
    return Context;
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
    const xoptions = {
      url: context.baseUri ?? undefined,
      encoding: context.encoding ?? undefined,
      option: context.options ?? undefined,
    };
    let xdoc: XmlDocument;
    try {
      if (context._source == null) {
        const error = new Error();
        error.domain = Error.NO_ERROR;
        error.code = 0;
        error.level = Error.NONE;
        error.int1 = 0;
        error.int2 = 0;
        throw error;
      }
      xdoc =
        typeof context._source === "string"
          ? LibXml2.XmlDocument.fromString(context._source, xoptions)
          : LibXml2.XmlDocument.fromBuffer(context._source, xoptions);
    } catch (e) {
      if (e instanceof LibXml2.XmlParseError) {
        let error = new Error(e.message);
        error.level = Error.FATAL;
        for (const xerror of e.details) {
          error = new Error(xerror.message.trim());
          error.level = xerror.level;
          error.file = xerror.file ?? null;
          error.line = xerror.line ?? null;
          Error.getHandler()?.(error);
        }
        throw error;
      }
      throw e;
    }

    for (const xerror of xdoc.warnings) {
      const error = new Error(xerror.message.trim());
      error.level = xerror.level;
      error.file = xerror.file ?? null;
      error.line = xerror.line ?? null;
      Error.getHandler()?.(error);
    }

    context.close();

    return new Document(xdoc);
  }
}

import { Nokogiri } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { XmlDocument, XmlTreeNode } from "libxml2-wasm";
import { Context, type IO } from "./parser/context.js";
import { rxmlErrorWrap, rxmlRaise } from "./error.js";
import { Callbacks, type SaxCallbacks } from "./sax-callbacks.js";

export class SaxParser {
  static Callbacks = Callbacks;

  readonly context: Context;
  callbacks: SaxCallbacks | null = null;

  constructor(context: Context | null = null) {
    if (context == null) {
      throw new ArgumentError(
        "An instance of a XML::Parser::Context must be passed to XML::SaxParser.new",
      );
    }
    this.context = context;
  }

  static async file(path: string | null): Promise<SaxParser> {
    const context = await Context.file(path);
    return new this(context);
  }

  static io(io: IO, options: { encoding?: string } = {}): SaxParser {
    const context = Context.io(io);
    if (options.encoding != null) context.encoding = options.encoding;
    return new this(context);
  }

  static string(string: string | null): SaxParser {
    const context = Context.string(string);
    return new this(context);
  }

  parse(): boolean {
    const LibXml2 = Nokogiri.LibXml2!;
    const handler = this.callbacks;
    const context = this.context;
    let xdoc: XmlDocument | null = null;
    if (context._source != null) {
      handler?.onStartDocument();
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
          if (handler != null) handler.onError(rxmlErrorWrap(xerror));
        }
      } catch (e) {
        if (!(e instanceof LibXml2.XmlParseError)) throw e;
        for (const xerror of e.details) {
          context.lastError = xerror;
          if (handler != null) handler.onError(rxmlErrorWrap(xerror));
        }
        handler?.onEndDocument();
      }
    }

    if (xdoc == null) {
      rxmlRaise(context.lastError);
    }

    try {
      if (handler != null) {
        this._walk(handler, xdoc.root);
        handler.onEndDocument();
      }
    } finally {
      xdoc.dispose();
    }
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  private _walk(handler: SaxCallbacks, xnode: XmlTreeNode): void {
    const LibXml2 = Nokogiri.LibXml2!;
    if (xnode instanceof LibXml2.XmlElement) {
      const attributes: Record<string, string> = {};
      for (const xattr of xnode.attrs) attributes[xattr.name] = xattr.value;
      const xprefix = xnode.namespacePrefix || null;
      const xuri = xnode.namespaceUri || null;
      const name = xprefix ? `${xprefix}:${xnode.name}` : xnode.name;
      if (typeof handler.onStartElement === "function") handler.onStartElement(name, attributes);
      const namespaces: Record<string, string | null> = {};
      for (const [nsPrefix, nsUri] of Object.entries(xnode.localNamespaces)) {
        namespaces[nsPrefix] = nsUri;
      }
      handler.onStartElementNs(xnode.name, attributes, xprefix, xuri, namespaces);
      let xcurrent = xnode.firstChild;
      while (xcurrent !== null) {
        this._walk(handler, xcurrent);
        xcurrent = xcurrent.next;
      }
      if (typeof handler.onEndElement === "function") handler.onEndElement(name);
      handler.onEndElementNs(xnode.name, xprefix, xuri);
    } else if (xnode instanceof LibXml2.XmlCData) {
      handler.onCdataBlock(xnode.content);
    } else if (xnode instanceof LibXml2.XmlText) {
      handler.onCharacters(xnode.content);
    } else if (xnode instanceof LibXml2.XmlComment) {
      handler.onComment(xnode.content);
    }
  }
}

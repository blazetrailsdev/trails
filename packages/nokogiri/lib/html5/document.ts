import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import type { Readable } from "../readable.js";
import { DocumentFragment } from "./document-fragment.js";
import { HTML5 } from "../namespaces.js";
import { XPathVisitor } from "../css/xpath-visitor.js";
import { Document as Html4Document } from "../html4/document.js";
import { Gumbo } from "../gumbo.js";

export const QuirksMode = {
  NO_QUIRKS: 0,
  QUIRKS: 1,
  LIMITED_QUIRKS: 2,
} as const;

/** @ts-expect-error TS2417: docs/porting/override-arity.md, "Override signature on the static side". */
export class Document extends Html4Document {
  declare document: Document;

  /** @internal */
  _url: string | null = null;
  quirksMode: number | null = null;
  /** @internal */
  parseNoscriptContentAsText: boolean | null = null;

  override get url(): string | null {
    return this._url;
  }

  static parse(
    stringOrIo: string | Readable | null = null,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
    block?: (options: Record<string, unknown>) => void,
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (block) block(options);
    if (stringOrIo == null) stringOrIo = "";

    if (typeof stringOrIo === "string") encoding ??= "UTF-8";

    if (rbObjRespondTo(stringOrIo, "read") && rbObjRespondTo(stringOrIo, "path")) {
      url ??= (stringOrIo as unknown as { path: string }).path;
    }
    if (!(rbObjRespondTo(stringOrIo, "read") || rbObjRespondTo(stringOrIo, "toStr"))) {
      throw new ArgumentError("not a string or IO object");
    }

    return this.doParse(stringOrIo, url, encoding, options);
  }

  static readIo(
    io: Readable,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (!rbObjRespondTo(io, "read")) {
      throw new ArgumentError("io object doesn't respond to :read");
    }

    return this.doParse(io, url, encoding, options);
  }

  static readMemory(
    string: string,
    url: string | null = null,
    encoding: string | null = null,
    options: { url?: string | null; encoding?: string | null; [key: string]: unknown } = {},
  ): Document {
    ({ url = url, encoding = encoding, ...options } = options);
    if (!rbObjRespondTo(string, "toStr")) {
      throw new ArgumentError("string object doesn't respond to :to_str");
    }

    return this.doParse(string, url, encoding, options);
  }

  /** @internal */
  private static doParse(
    stringOrIo: string | Readable,
    url: string | null,
    encoding: string | null,
    options: Record<string, unknown>,
  ): Document {
    options = { ...options };
    const string = HTML5.readAndEncode(stringOrIo, encoding);

    if (options.maxAttributes == null || options.maxAttributes === false) {
      options.maxAttributes = Gumbo.DEFAULT_MAX_ATTRIBUTES;
    }
    if (options.maxErrors == null || options.maxErrors === false) {
      const maxParseErrors = options.maxParseErrors;
      delete options.maxParseErrors;
      options.maxErrors =
        maxParseErrors == null || maxParseErrors === false
          ? Gumbo.DEFAULT_MAX_ERRORS
          : maxParseErrors;
    }
    if (options.maxTreeDepth == null || options.maxTreeDepth === false) {
      options.maxTreeDepth = Gumbo.DEFAULT_MAX_TREE_DEPTH;
    }

    const noscriptContentAsText =
      options.parseNoscriptContentAsText != null && options.parseNoscriptContentAsText !== false;

    const doc = Gumbo.parse(string, url, this, options as Parameters<typeof Gumbo.parse>[3]);
    doc.encoding = "UTF-8";
    doc.parseNoscriptContentAsText = noscriptContentAsText;
    return doc;
  }

  fragment(markup: string | null = null): DocumentFragment {
    return new DocumentFragment(this, markup);
  }

  xpathDoctype(): XPathVisitor["doctype"] {
    return XPathVisitor.DoctypeConfig.HTML5;
  }
}

HTML5.Document = Document;
HTML5.QuirksMode = QuirksMode;

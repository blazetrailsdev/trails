import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { b } from "@blazetrails/ruby-compat/string/b";

import { HTML4, XML } from "../namespaces.js";
import type { Readable } from "../readable.js";
import { Document as SaxDocument } from "../xml/sax/document.js";

export class EncodingReader {
  static readonly EncodingFound = class EncodingFound extends StandardError {
    readonly foundEncoding: string;

    constructor(encoding: string) {
      super(`encoding found: ${encoding}`);
      this.foundEncoding = encoding;
    }
  };

  static readonly SAXHandler = class SAXHandler extends SaxDocument {
    encoding: string | null;

    constructor() {
      super();
      this.encoding = null;
    }

    override startElement(name: string, attrs: ReadonlyArray<[string, string | null]> = []): void {
      if (name !== "meta") return;

      const attr = Object.fromEntries(attrs);
      const charset = attr["charset"];
      if (charset != null) this.encoding = charset;
      const httpEquiv = attr["http-equiv"];
      if (httpEquiv != null && /^Content-Type$/i.test(httpEquiv)) {
        const m = /;\s*charset\s*=\s*([\w-]+)/.exec(attr["content"] ?? "");
        if (m) this.encoding = m[1];
      }
    }
  };

  private readonly _io: Readable;
  private _firstchunk: string | Uint8Array | null;
  encodingFound: InstanceType<typeof EncodingReader.EncodingFound> | null;

  /**
   * @missingRailsCall parse — PERMANENT
   * @missingRailsArgs new — PERMANENT
   */
  static detectEncoding(chunk: string | Uint8Array): string | null {
    const m = /^(<\?xml[ \t\r\n][^>]*>)/.exec(
      typeof chunk === "string" ? chunk : new TextDecoder("latin1").decode(chunk),
    );
    if (m) return XML(m[1]).encoding;

    const handler = new EncodingReader.SAXHandler();
    const parser = new HTML4.SAX.PushParser(handler);
    try {
      parser.write(chunk);
    } catch (e) {
      if (!(e instanceof StandardError)) throw e;
    }
    return handler.encoding;
  }

  constructor(io: Readable) {
    this._io = io;
    this._firstchunk = null;
    this.encodingFound = null;
  }

  read(len: number): string | Uint8Array | null {
    if (this._firstchunk === null) {
      this._firstchunk = this._io.read(len);
      if (this._firstchunk === null) return null;

      const encoding = EncodingReader.detectEncoding(this._firstchunk);
      if (encoding != null) {
        throw (this.encodingFound = new EncodingReader.EncodingFound(encoding));
      }
    }
    this.encodingFound = null;

    let ret = this._firstchunk.slice(0, len);
    this._firstchunk = this._firstchunk.slice(len);
    if ((len -= ret.length) > 0) {
      const rest = this._io.read(len);
      if (rest !== null) {
        ret =
          typeof ret === "string" && typeof rest === "string"
            ? ret + rest
            : Uint8Array.from([...b(ret), ...b(rest)]);
      }
    }
    return ret.length === 0 ? null : ret;
  }
}

HTML4.EncodingReader = EncodingReader;

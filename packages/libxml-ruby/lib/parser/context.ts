import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import type { Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { rbBuiltinClassName } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Document } from "../document.js";
import { Error, type XmlError } from "../error.js";

export interface IO {
  read(): string | Uint8Array | null;
}

export class Context {
  io: IO | null = null;
  private _baseUri: string | null = null;
  encoding: string | null = null;
  options: number | null = null;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _source: string | Uint8Array | null;

  /** @internal */
  lastError: XmlError = { level: Error.NONE };

  constructor(_source: string | Uint8Array) {
    this._source = _source;
  }

  get baseUri(): string | null {
    return this._baseUri;
  }

  set baseUri(url: string) {
    if (typeof url !== "string")
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(url)} (expected String)`);

    if (this._baseUri == null) {
      this._baseUri = url;
    }
  }

  static document(document: Document | null, options: number | null = null): Context {
    if (!(document instanceof Document))
      throw new TypeError("Must pass an LibXML::XML::Document object");
    const result = new Context(document.toString({ indent: false }));
    result.options = options;
    return result;
  }

  static async file(file: string | null, options: number | null = null): Promise<Context> {
    if (typeof file !== "string")
      throw new TypeError(`no implicit conversion of ${rbBuiltinClassName(file)} into String`);
    let bytes: Uint8Array;
    try {
      bytes = await File.binreadAsync(file);
    } catch (e) {
      const errno = (Errno as Record<string, new () => Exception>)[(e as { code: string }).code];
      const error = new Error(
        `failed to load "${file}": ${errno != null ? new errno().message : (e as Exception).message}`,
      );
      error.level = Error.WARNING;
      throw error;
    }
    const result = new Context(bytes);
    result.baseUri = file;
    result.options = options;
    return result;
  }

  static io(io: IO | null, options: number | null = null): Context {
    if (io == null) throw new TypeError("Must pass in an IO object");
    const result = new Context(io.read() ?? "");
    result.io = io;
    result.options = options;
    return result;
  }

  static string(string: string | null, options: number | null = null): Context {
    if (typeof string !== "string")
      throw new TypeError(`wrong argument type ${rbBuiltinClassName(string)} (expected String)`);
    if (string.length === 0)
      throw new ArgumentError("Must specify a string with one or more characters");
    const result = new Context(string);
    result.options = options;
    return result;
  }

  close(): null {
    this._source = null;
    return null;
  }
}

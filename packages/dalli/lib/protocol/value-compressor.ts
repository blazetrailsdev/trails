import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Compressor } from "../compressor.js";
import { UnmarshalError, Dalli } from "../dalli.js";
import { Flags } from "../flags.js";
import type { WriteOptions } from "./value-serializer.js";
import type { ClientOptions } from "../client.js";

type Bytes = Uint8Array;
type CompressorLike = {
  compress(data: Bytes): Bytes;
  decompress(data: Bytes, options?: { maxBytes?: number | null }): Bytes;
};

const KEYWORD_PARAMETER_TYPES = Object.freeze([":key", ":keyreq"]);

export class ValueCompressor {
  static readonly DEFAULTS = Object.freeze({
    compress: true,
    compressor: Compressor,
    compressionMinSize: 4 * 1024,
    decompressedMaxBytes: 128 * 1024 * 1024,
  });

  static readonly OPTIONS = Object.freeze(Object.keys(ValueCompressor.DEFAULTS));

  /** @internal */
  private _compressorAcceptsMaxBytes: boolean | undefined;

  /** @internal */
  private _compressionOptions: typeof ValueCompressor.DEFAULTS;

  constructor(clientOptions: ClientOptions) {
    const sliced: { [key: string]: unknown } = {};
    for (const name of ValueCompressor.OPTIONS) {
      if (Object.hasOwn(clientOptions, name))
        sliced[name] = (clientOptions as Record<string, unknown>)[name];
    }
    this._compressionOptions = { ...ValueCompressor.DEFAULTS, ...sliced };
  }

  store(
    value: Bytes,
    reqOptions: WriteOptions | null | undefined,
    bitflags: number,
  ): [Bytes, number] {
    const doCompress = this.isCompressValue(value, reqOptions);
    const storeValue = doCompress ? this.compressor().compress(value) : value;
    if (doCompress) bitflags |= Flags.COMPRESSED;

    return [storeValue, bitflags];
  }

  retrieve(value: Bytes, bitflags: number): Bytes {
    if ((bitflags & Flags.COMPRESSED) === 0) return value;

    try {
      const maxBytes = this._compressionOptions.decompressedMaxBytes;
      if (maxBytes != null && this.isCompressorAcceptsMaxBytes()) {
        return this.compressor().decompress(value, { maxBytes });
      } else {
        return this.compressor().decompress(value);
      }
    } catch (error) {
      if (!(error instanceof Zlib.Error)) throw error;
      throw new UnmarshalError(`Unable to uncompress value: ${error.message}`);
    }
  }

  isCompressorAcceptsMaxBytes(): boolean {
    if (this._compressorAcceptsMaxBytes !== undefined) return this._compressorAcceptsMaxBytes;

    try {
      return (this._compressorAcceptsMaxBytes = rbObjMethod(this.compressor(), "decompress")
        .parameters()
        .some(([type, name]) => name === ":maxBytes" && KEYWORD_PARAMETER_TYPES.includes(type)));
    } catch (error) {
      if (!(error instanceof NameError)) throw error;
      return (this._compressorAcceptsMaxBytes = false);
    }
  }

  isCompressByDefault(): boolean {
    return this._compressionOptions.compress;
  }

  compressor(): CompressorLike {
    return this._compressionOptions.compressor;
  }

  compressionMinSize(): number {
    return this._compressionOptions.compressionMinSize;
  }

  isCompressValue(value: Bytes, reqOptions: WriteOptions | null | undefined): boolean {
    if (reqOptions?.raw) return false;
    if (!(value.length >= this.compressionMinSize())) return false;
    if (!(reqOptions && reqOptions.compress != null)) return this.isCompressByDefault();

    return !!reqOptions.compress;
  }
}

Dalli.Protocol.ValueCompressor = ValueCompressor;

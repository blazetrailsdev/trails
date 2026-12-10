import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { UnmarshalError } from "./dalli.js";

type Bytes = Uint8Array;

export class Compressor {
  /** @missingRailsCall deflate_fully — PERMANENT */
  static compress(data: string | Bytes): Bytes {
    return Zlib.Deflate.deflate(data);
  }

  static readonly MAX_EXPANSION = 1032;
  static readonly INFLATE_SLICE_BYTES = 64 * 1024;

  /** @missingRailsCall inflate_within_limit — PERMANENT */
  static decompress(data: Bytes, { maxBytes = null }: { maxBytes?: number | null } = {}): Bytes {
    const out = Zlib.Inflate.inflate(data);
    if (Compressor.isMayExceed(data, maxBytes)) Compressor.appendWithinLimit(out, null, maxBytes!);
    return out;
  }

  static isMayExceed(data: Bytes, maxBytes: number | null): boolean {
    return maxBytes != null ? data.length * Compressor.MAX_EXPANSION > maxBytes : false;
  }

  static appendWithinLimit(out: Bytes, _chunk: Bytes | null, maxBytes: number): Bytes {
    if (out.length <= maxBytes) return out;

    throw new UnmarshalError(
      `Decompressed value exceeds ${maxBytes} bytes (decompressed_max_bytes)`,
    );
  }
}

import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { UnmarshalError } from "./dalli.js";

type Bytes = Uint8Array;
type Inflater = InstanceType<typeof Zlib.Inflate>;

export class Compressor {
  /** @missingRailsCall deflate_fully — PERMANENT */
  static compress(data: string | Bytes): Bytes {
    return Zlib.Deflate.deflate(data);
  }

  static readonly MAX_EXPANSION = 1032;
  static readonly INFLATE_SLICE_BYTES = 64 * 1024;

  static decompress(data: Bytes, { maxBytes = null }: { maxBytes?: number | null } = {}): Bytes {
    if (!Compressor.isMayExceed(data, maxBytes)) {
      return Compressor.inflateFully(new Zlib.Inflate(), data);
    }

    return Compressor.inflateWithinLimit(new Zlib.Inflate(), data, maxBytes!);
  }

  static inflateFully(inflater: Inflater, data: Bytes): Bytes {
    try {
      return Compressor.finishStream(inflater, Compressor.feed(inflater, data) ?? new Uint8Array());
    } finally {
      inflater.close();
    }
  }

  static feed(inflater: Inflater, data: Bytes): Bytes | null {
    try {
      return inflater.inflate(data);
    } catch (error) {
      if (error instanceof Zlib.BufError) return null;
      throw error;
    }
  }

  static finishStream(stream: Inflater, out: Bytes): Bytes {
    while (!stream.isFinished()) out = concat(out, Compressor.nextChunk(stream));
    return out;
  }

  static nextChunk(stream: Inflater): Bytes {
    const chunk = stream.finish();
    if (chunk.length === 0) throw new Zlib.BufError("buffer error");

    return chunk;
  }

  static isMayExceed(data: Bytes, maxBytes: number | null): boolean {
    return maxBytes != null ? data.length * Compressor.MAX_EXPANSION > maxBytes : false;
  }

  static inflateWithinLimit(inflater: Inflater, data: Bytes, maxBytes: number): Bytes {
    try {
      let out: Bytes = new Uint8Array();
      for (let pos = 0; pos <= data.length - 1; pos += Compressor.INFLATE_SLICE_BYTES) {
        out = Compressor.inflateSlice(
          inflater,
          data.subarray(pos, pos + Compressor.INFLATE_SLICE_BYTES),
          out,
          maxBytes,
        );
        if (inflater.isFinished()) break;
      }
      while (!inflater.isFinished()) {
        out = Compressor.appendWithinLimit(out, Compressor.nextChunk(inflater), maxBytes);
      }
      return out;
    } finally {
      inflater.close();
    }
  }

  static inflateSlice(inflater: Inflater, slice: Bytes, out: Bytes, maxBytes: number): Bytes {
    const rest = Compressor.feed(inflater, slice);
    return Compressor.appendWithinLimit(out, rest, maxBytes);
  }

  static appendWithinLimit(out: Bytes, chunk: Bytes | null, maxBytes: number): Bytes {
    if (chunk) out = concat(out, chunk);
    if (out.length <= maxBytes) return out;

    throw new UnmarshalError(
      `Decompressed value exceeds ${maxBytes} bytes (decompressed_max_bytes)`,
    );
  }
}

function concat(out: Bytes, chunk: Bytes): Bytes {
  if (chunk.length === 0) return out;
  const dst = new Uint8Array(out.length + chunk.length);
  dst.set(out);
  dst.set(chunk, out.length);
  return dst;
}

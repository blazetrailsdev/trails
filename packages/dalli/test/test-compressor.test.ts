import "./helper.js";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { UnmarshalError } from "../lib/dalli.js";
import { Compressor, GzipCompressor } from "../lib/compressor.js";

const encoder = new TextEncoder();

function b(str: string): Uint8Array {
  return Uint8Array.from(str, (c) => c.charCodeAt(0));
}

function bin(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("latin1");
}

function concat(...parts: Uint8Array[]): Uint8Array {
  return new Uint8Array(Buffer.concat(parts));
}

describe("Dalli::Compressor", () => {
  it("compresses data using Zlib::Deflate", () => {
    expect(Compressor.compress("abcd")).toEqual(b("x\x9CKLJN\x01\x00\x03\xD8\x01\x8B"));
    expect(Compressor.compress("the quick brown fox jumps")).toEqual(
      b("x\x9C+\xC9HU(,\xCDL\xCEVH*\xCA/\xCFSH\xCB\xAFP\xC8*\xCD-(\x06\x00z\x06\t\x83"),
    );
  });

  it("deccompresses data using Zlib::Deflate", () => {
    expect(Compressor.decompress(b("x\x9CKLJN\x01\x00\x03\xD8\x01\x8B"))).toEqual(
      encoder.encode("abcd"),
    );
    expect(
      Compressor.decompress(
        b("x\x9C+\xC9HU(,\xCDL\xCEVH*\xCA/\xCFSH\xCB\xAFP\xC8*\xCD-(\x06\x00z\x06\t\x83"),
      ),
    ).toEqual(encoder.encode("the quick brown fox jumps"));
  });
});

for (const [name, compressor] of [
  ["Dalli::Compressor", Compressor],
  ["Dalli::GzipCompressor", GzipCompressor],
] as const) {
  describe(`${name}.decompress with max_bytes`, () => {
    const data = encoder.encode("abc".repeat(100_000));
    const compressed = compressor.compress(data);

    it("returns values within the limit unchanged", () => {
      expect(bin(compressor.decompress(compressed, { maxBytes: data.length }))).toBe(bin(data));
    });

    it("raises UnmarshalError for values that decompress past the limit", () => {
      const decompress = () => compressor.decompress(compressed, { maxBytes: 1024 });
      expect(decompress).toThrow(UnmarshalError);
      let error: Error | null = null;
      try {
        decompress();
      } catch (e) {
        error = e as Error;
      }

      expect(error!.message).toMatch(/exceeds 1024 bytes/);
    });

    it("stops a decompression bomb without inflating it fully", () => {
      const bomb = compressor.compress(new Uint8Array(16 * 1024 * 1024));

      expect(() => compressor.decompress(bomb, { maxBytes: 1024 * 1024 })).toThrow(UnmarshalError);
    });

    it("ignores data after the end of the stream, as without max_bytes", () => {
      for (const input of [
        concat(compressed, encoder.encode("TRAILER")),
        concat(compressed, compressed),
        concat(compressed, encoder.encode("x".repeat(200_000))),
      ]) {
        expect(bin(compressor.decompress(input))).toBe(
          bin(compressor.decompress(input, { maxBytes: 10_000_000 })),
        );
      }
    });

    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — "A signal that interrupts zlib": the test skips itself off MRI, as it needs MRI signal handling.
    it.skip("round-trips values while signals interrupt zlib", () => {});

    it("has no limit without max_bytes", () => {
      expect(bin(compressor.decompress(compressed))).toBe(bin(data));
    });

    it("inflates a value whose compressed form spans many input slices", () => {
      const mixed = concat(randomBytes(300_000), encoder.encode("xyz".repeat(100_000)));
      const packed = compressor.compress(mixed);

      expect(packed.length).toBeGreaterThan(4 * Compressor.INFLATE_SLICE_BYTES);
      expect(bin(compressor.decompress(packed, { maxBytes: mixed.length }))).toBe(bin(mixed));
      expect(() => compressor.decompress(packed, { maxBytes: mixed.length - 1 })).toThrow(
        UnmarshalError,
      );
    });
  });
}

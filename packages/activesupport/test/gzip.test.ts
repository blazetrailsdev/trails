import { describe, it, expect } from "vitest";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Gzip } from "../lib/gzip.js";
import { constants } from "node:zlib";
import { assertNot } from "../lib/testing/assertions.js";

describe("GzipTest", () => {
  it("compress should decompress to the same value", () => {
    expect(Gzip.decompress(Gzip.compress("Hello World"))).toBe("Hello World");
    expect(Gzip.decompress(Gzip.compress("Hello World", constants.Z_NO_COMPRESSION))).toBe(
      "Hello World",
    );
    expect(Gzip.decompress(Gzip.compress("Hello World", constants.Z_BEST_SPEED))).toBe(
      "Hello World",
    );
    expect(Gzip.decompress(Gzip.compress("Hello World", constants.Z_BEST_COMPRESSION))).toBe(
      "Hello World",
    );
    expect(Gzip.decompress(Gzip.compress("Hello World", undefined, constants.Z_FILTERED))).toBe(
      "Hello World",
    );
    expect(Gzip.decompress(Gzip.compress("Hello World", undefined, constants.Z_HUFFMAN_ONLY))).toBe(
      "Hello World",
    );
    expect(Gzip.decompress(Gzip.compress("Hello World", undefined, undefined))).toBe("Hello World");
  });

  it("compress should return a binary string", () => {
    const compressed = Gzip.compress("");

    expect(compressed.constructor).toBe(Uint8Array);
    assertNot(compressed.length === 0, "a compressed blank string should not be blank");
  });

  it("compress should return gzipped string by compression level", () => {
    const sourceString = "Hello World".repeat(100);

    const gzippedBySpeed = Gzip.compress(sourceString, constants.Z_BEST_SPEED);
    expect(Gzip.decompress(gzippedBySpeed)).toBe(sourceString);

    const gzippedByBestCompression = Gzip.compress(sourceString, constants.Z_BEST_COMPRESSION);
    expect(Gzip.decompress(gzippedByBestCompression)).toBe(sourceString);

    expect(gzippedByBestCompression.length < gzippedBySpeed.length).toBe(true);
  });

  it("sets mtime to zero", () => {
    const compressed = Gzip.compress("Hello World");
    const io = new StringIO(compressed);
    expect(new Zlib.GzipReader(io).mtime).toBe(0);
  });

  it("decompress checks crc", () => {
    const compressed = Gzip.compress("Hello World");
    const firstCrcByteIndex = compressed.length - 8;
    compressed[firstCrcByteIndex] ^= 0xff;
    expect(() => Gzip.decompress(compressed)).toThrow(Zlib.GzipFile.CRCError);
  });
});

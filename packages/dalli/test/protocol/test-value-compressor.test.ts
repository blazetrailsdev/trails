import "../helper.js";
import { describe, expect, it } from "vitest";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Compressor } from "../../lib/compressor.js";
import { UnmarshalError } from "../../lib/dalli.js";
import { Flags } from "../../lib/flags.js";
import { ValueCompressor } from "../../lib/protocol/value-compressor.js";

const decoder = new TextDecoder();

describe("Dalli::Protocol::ValueCompressor", () => {
  describe("decompressed_max_bytes", () => {
    const data = "abc".repeat(100_000);
    const compressed = Compressor.compress(data);
    const bitflags = Flags.COMPRESSED;

    it("defaults to 128 MiB", () => {
      expect(ValueCompressor.DEFAULTS.decompressedMaxBytes).toBe(128 * 1024 * 1024);
    });

    it("rejects values that decompress past the configured limit", () => {
      const vc = new ValueCompressor({ decompressedMaxBytes: 1024 });

      expect(() => vc.retrieve(compressed, bitflags)).toThrow(UnmarshalError);
    });

    it("can be disabled with nil", () => {
      const vc = new ValueCompressor({ decompressedMaxBytes: null });

      expect(decoder.decode(vc.retrieve(compressed, bitflags))).toBe(data);
    });

    it("still calls a custom compressor that only defines decompress(data)", () => {
      const custom = class {
        static compress(data: Uint8Array) {
          return Zlib.Deflate.deflate(data);
        }
        static decompress(data: Uint8Array) {
          return Zlib.Inflate.inflate(data);
        }
      };
      const vc = new ValueCompressor({ compressor: custom, decompressedMaxBytes: 1024 });

      expect(decoder.decode(vc.retrieve(compressed, bitflags))).toBe(data);
    });
  });
});

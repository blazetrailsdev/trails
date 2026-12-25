import "../helper.js";
import { describe, expect, it, vi } from "vitest";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Compressor } from "../../lib/compressor.js";
import { UnmarshalError } from "../../lib/dalli.js";
import { Flags } from "../../lib/flags.js";
import { ValueCompressor } from "../../lib/protocol/value-compressor.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const rand = (n: number) => Math.floor(Math.random() * n);

const unmocked = (name: string) => () => {
  throw new Error(`unmocked method :${name}`);
};

const mockCompressor = () => ({
  compress: vi.fn<(data: Uint8Array) => Uint8Array>(unmocked("compress")),
  decompress: vi.fn<(data: Uint8Array) => Uint8Array>(unmocked("decompress")),
});

const raised = (error: new (message: string) => Error, block: () => unknown): Error => {
  let exception: Error | null = null;
  expect(() => {
    try {
      block();
    } catch (e) {
      exception = e as Error;
      throw e;
    }
  }).toThrow(error);
  return exception!;
};

describe("Dalli::Protocol::ValueCompressor", () => {
  describe("options", () => {
    describe("compress_by_default?", () => {
      describe("when the compress option is unspecified", () => {
        it("defaults to true", () => {
          expect(new ValueCompressor({}).isCompressByDefault()).toBeTruthy();
        });
      });

      describe("when the compress option is explicitly true", () => {
        it("is true", () => {
          expect(new ValueCompressor({ compress: true }).isCompressByDefault()).toBeTruthy();
        });
      });

      describe("when the compress option is explicitly false", () => {
        it("is false", () => {
          expect(new ValueCompressor({ compress: false }).isCompressByDefault()).toBeFalsy();
        });
      });
    });

    describe("compressor", () => {
      describe("when the compressor option is unspecified", () => {
        it("defaults to Dalli::Compressor", () => {
          expect(new ValueCompressor({}).compressor()).toBe(Compressor);
        });
      });

      describe("when the compressor option is explicitly specified", () => {
        it("uses the explicit option", () => {
          const dummyCompressor = {};

          expect(new ValueCompressor({ compressor: dummyCompressor }).compressor()).toBe(
            dummyCompressor,
          );
        });
      });
    });

    describe("compression_min_size", () => {
      describe("when the compression_min_size option is unspecified", () => {
        it("defaults to 4 KB", () => {
          expect(new ValueCompressor({}).compressionMinSize()).toBe(4096);
        });
      });

      describe("when the compression_min_size option is explicitly specified", () => {
        it("uses the explicit option", () => {
          const size = 1 + rand(4096);

          expect(new ValueCompressor({ compressionMinSize: size }).compressionMinSize()).toBe(size);
        });
      });
    });
  });

  describe("store", () => {
    const compressedDummy = encoder.encode(SecureRandom.hex(8));

    describe("when the raw value is below the compression_min_size", () => {
      describe("when no compression_min_size options is set", () => {
        describe("when the value size is less than the default compression_min_size", () => {
          const rawValue = encoder.encode("a".repeat(4096 - 1));

          describe("when the client-level compress option is set to true", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });

          describe("when the client-level compress option is set to false", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });
        });

        describe("when the value size is greater than the default compression_min_size", () => {
          const rawValue = encoder.encode("a".repeat(4096 + 1));

          describe("when the client-level compress option is set to true", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });

          describe("when the client-level compress option is set to false", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });
        });
      });

      describe("when a compression_min_size options is explicitly set", () => {
        const compressionMinSize = 512;

        describe("when the value size is less than the explicit compression size", () => {
          const rawValue = encoder.encode("a".repeat(compressionMinSize - 1));

          describe("when the client-level compress option is set to true", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });

          describe("when the client-level compress option is set to false", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });
        });

        describe("when the value size is greater than the explicit compression size", () => {
          const rawValue = encoder.encode("a".repeat(compressionMinSize + 1));

          describe("when the client-level compress option is set to true", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: true });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });

          describe("when the client-level compress option is set to false", () => {
            describe("when the request options do not specify an explicit compress option", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                const [val, newbitflags] = vc.store(rawValue, {}, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });

            describe("when the request options specify compress as true", () => {
              it("compresses the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                compressor.compress.mockReturnValueOnce(compressedDummy);
                const [val, newbitflags] = vc.store(rawValue, { compress: true }, bitflags);

                expect(val).toBe(compressedDummy);
                expect(newbitflags).toBe(bitflags | 0x2);
                expect(compressor.compress).toHaveBeenCalledExactlyOnceWith(rawValue);
              });
            });

            describe("when the request options specify compress as false", () => {
              it("does not compress the argument", () => {
                const bitflags = rand(32);
                const compressor = mockCompressor();
                const vc = new ValueCompressor({ compressor, compressionMinSize, compress: false });
                const [val, newbitflags] = vc.store(rawValue, { compress: false }, bitflags);

                expect(val).toBe(rawValue);
                expect(newbitflags).toBe(bitflags);
              });
            });
          });
        });
      });
    });

    describe("when the request options specify raw", () => {
      const vc = new ValueCompressor({ compress: true });
      const rawValue = encoder.encode("a".repeat(5000));

      it("does not compress a value above the compression_min_size", () => {
        const bitflags = rand(32);
        const [val, newbitflags] = vc.store(rawValue, { raw: true }, bitflags);

        expect(val).toBe(rawValue);
        expect(newbitflags).toBe(bitflags);
      });

      it("does not compress even when compress is explicitly true", () => {
        const bitflags = rand(32);
        const [val, newbitflags] = vc.store(rawValue, { raw: true, compress: true }, bitflags);

        expect(val).toBe(rawValue);
        expect(newbitflags).toBe(bitflags);
      });

      it("still compresses when raw is false", () => {
        const [val, newbitflags] = vc.store(rawValue, { raw: false }, 0);

        expect(newbitflags).toBe(Flags.COMPRESSED);
        expect(Compressor.decompress(val)).toEqual(rawValue);
      });
    });
  });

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

  describe("retrieve", () => {
    const rawValue = encoder.encode(SecureRandom.hex(8));
    const decompressedDummy = encoder.encode(SecureRandom.hex(8));

    describe("when the bitflags do not specify compression", () => {
      it("should return the value without decompressing", () => {
        const vc = new ValueCompressor({ compressor: mockCompressor() });
        let bitflags = rand(32);
        bitflags &= 0xfffd;

        expect(bitflags & 0x2).toBe(0);
        expect(vc.retrieve(rawValue, bitflags)).toBe(rawValue);
      });
    });

    describe("when the bitflags specify compression", () => {
      it("should decompress the value", () => {
        const compressor = mockCompressor();
        const vc = new ValueCompressor({ compressor });
        compressor.decompress.mockReturnValueOnce(decompressedDummy);
        let bitflags = rand(32);
        bitflags |= 0x2;

        expect(bitflags & 0x2).toBe(0x2);
        expect(vc.retrieve(rawValue, bitflags)).toBe(decompressedDummy);
        expect(compressor.decompress).toHaveBeenCalledExactlyOnceWith(rawValue);
      });
    });

    describe("when the decompression raises a Zlib::Error", () => {
      it("translates that into a UnmarshalError", () => {
        const errorMessage = SecureRandom.hex(10);
        const vc = new ValueCompressor({});
        using _stub = vi.spyOn(Compressor, "decompress").mockImplementation(() => {
          throw new Zlib.Error(errorMessage);
        });
        let bitflags = rand(32);
        bitflags |= 0x2;

        expect(bitflags & 0x2).toBe(0x2);
        const exception = raised(UnmarshalError, () => vc.retrieve(rawValue, bitflags));

        expect(exception.message).toBe(`Unable to uncompress value: ${errorMessage}`);
      });
    });
  });
});

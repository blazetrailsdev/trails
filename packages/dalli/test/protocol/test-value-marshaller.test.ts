import { bytes } from "../helper.js";
import { describe, expect, it } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Compressor } from "../../lib/compressor.js";
import { ValueOverMaxSize } from "../../lib/dalli.js";
import { StringMarshaller } from "../../lib/protocol/string-marshaller.js";
import { ValueMarshaller } from "../../lib/protocol/value-marshaller.js";

const encoder = new TextEncoder();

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

describe("Dalli::Protocol::ValueMarshaller", () => {
  describe("options", () => {
    describe("value_max_bytes", () => {
      describe("by default", () => {
        it("sets value_max_bytes to 1MB by default", () => {
          expect(new ValueMarshaller({}).valueMaxBytes()).toBe(1024 * 1024);
        });
      });

      describe("with a user specified value", () => {
        it("sets value_max_bytes to the user specified value", () => {
          const valueMaxBytes = Math.floor(Math.random() * 4 * 1024 * 1024) + 1;

          expect(new ValueMarshaller({ valueMaxBytes }).valueMaxBytes()).toBe(valueMaxBytes);
        });
      });

      describe("with a String value", () => {
        const options = { valueMaxBytes: "2048" };

        it("converts it to an Integer", () => {
          expect(new ValueMarshaller(options).valueMaxBytes()).toBe(2048);
        });

        it("enforces the limit when storing", () => {
          const subject = new ValueMarshaller(options);

          expect(subject.store("key", "abc", { raw: true })).toEqual([encoder.encode("abc"), 0x0]);
          expect(() =>
            subject.store("key", "a".repeat(2048), { raw: true, compress: false }),
          ).toThrow(ValueOverMaxSize);
        });
      });
    });
  });

  describe("store", () => {
    const key = SecureRandom.hex(5);
    const compressedSerializedValue = (val: string) => Compressor.compress(Marshal.dump(val));
    const overMaxMessage = (max: number, value: Uint8Array) => {
      const overhead = ValueMarshaller.ITEM_OVERHEAD_BYTES;
      return (
        `Value for ${key} over max size: ${max} <= ${value.length + key.length + overhead} ` +
        `(${value.length} value bytes + ${key.length} key bytes + ${overhead} item overhead)`
      );
    };

    describe("when the bytesize is under value_max_bytes", () => {
      const marshaller = new ValueMarshaller({});

      describe("when the raw option is not specified", () => {
        describe("when the serialized value is above the minimum compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(4096);

            expect(marshaller.store(key, val, {})).toEqual([compressedSerializedValue(val), 0x3]);
          });
        });

        describe("when the value is below the minimum compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, {})).toEqual([Marshal.dump(val), 0x1]);
          });
        });
      });

      describe("when the raw option is specified", () => {
        const reqOptions = { raw: true };

        describe("when the value is above the minimum compression size", () => {
          it("returns the value uncompressed", () => {
            const val = SecureRandom.hex(4096);

            expect(marshaller.store(key, val, reqOptions)).toEqual([encoder.encode(val), 0x0]);
          });
        });

        describe("when the value is below the minimum compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, reqOptions)).toEqual([encoder.encode(val), 0x0]);
          });
        });
      });
    });

    describe("when the value_max_bytes is the default 1MB", () => {
      const marshaller = new ValueMarshaller({});

      describe("when the raw option is not specified", () => {
        describe("when the compressed, serialized value is above the value_max_bytes size", () => {
          it("raises an error with the expected message", () => {
            const val = SecureRandom.hex(4 * 1024 * 1024);

            const exception = raised(ValueOverMaxSize, () => marshaller.store(key, val, {}));

            expect(exception.message).toBe(
              overMaxMessage(1024 * 1024, compressedSerializedValue(val)),
            );
          });
        });

        describe("when the serialized value is below the value_max_bytes size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(4096);

            expect(marshaller.store(key, val, {})).toEqual([compressedSerializedValue(val), 0x3]);
          });
        });

        describe("when the serialized value is below the value_max_bytes size and min compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, {})).toEqual([Marshal.dump(val), 0x1]);
          });
        });
      });

      describe("when the raw option is specified", () => {
        const reqOptions = { raw: true };

        describe("when the raw value is above the value_max_bytes size", () => {
          it("raises an error with the expected message", () => {
            const val = SecureRandom.hex(4 * 1024 * 1024);

            const exception = raised(ValueOverMaxSize, () =>
              marshaller.store(key, val, reqOptions),
            );

            expect(exception.message).toBe(overMaxMessage(1024 * 1024, encoder.encode(val)));
          });
        });

        describe("when the value is below the value_max_bytes size and above the minimum compression size", () => {
          it("returns the value uncompressed", () => {
            const val = SecureRandom.hex(4096);

            expect(marshaller.store(key, val, reqOptions)).toEqual([encoder.encode(val), 0x0]);
          });
        });

        describe("when the raw value is below the value_max_bytes size and min compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, reqOptions)).toEqual([encoder.encode(val), 0x0]);
          });
        });
      });
    });

    describe("when the value_max_bytes is customized", () => {
      const valueMaxBytes = 512;
      const marshaller = new ValueMarshaller({ valueMaxBytes });

      describe("when the raw option is not specified", () => {
        describe("when the compressed, serialized value is above the value_max_bytes size", () => {
          it("raises an error with the expected message", () => {
            const val = SecureRandom.hex(4096);

            const exception = raised(ValueOverMaxSize, () => marshaller.store(key, val, {}));

            expect(exception.message).toBe(
              overMaxMessage(valueMaxBytes, compressedSerializedValue(val)),
            );
          });
        });

        describe("when the serialized value is below the value_max_bytes size and min compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, {})).toEqual([Marshal.dump(val), 0x1]);
          });
        });
      });

      describe("when the raw option is specified", () => {
        const reqOptions = { raw: true };

        describe("when the raw value is above the value_max_bytes size", () => {
          it("raises an error with the expected message", () => {
            const val = SecureRandom.hex(4096);

            const exception = raised(ValueOverMaxSize, () =>
              marshaller.store(key, val, reqOptions),
            );

            expect(exception.message).toBe(overMaxMessage(valueMaxBytes, encoder.encode(val)));
          });
        });

        describe("when the raw value is below the value_max_bytes size and min compression size", () => {
          it("return the expected value and flags", () => {
            const val = SecureRandom.hex(128);

            expect(marshaller.store(key, val, reqOptions)).toEqual([encoder.encode(val), 0x0]);
          });
        });
      });
    });
  });

  describe("item size limit", () => {
    const valueMaxBytes = 1024;
    const overhead = ValueMarshaller.ITEM_OVERHEAD_BYTES;
    const key = "k".repeat(10);
    const largestValueSize = valueMaxBytes - key.length - overhead;
    const reqOptions = { raw: true, compress: false };

    it("uses the measured worst-case memcached item overhead", () => {
      expect(overhead).toBe(63);
    });

    for (const [name, klass] of [
      ["Dalli::Protocol::ValueMarshaller", ValueMarshaller],
      ["Dalli::Protocol::StringMarshaller", StringMarshaller],
    ] as const) {
      describe(name, () => {
        const marshaller = new klass({ valueMaxBytes });

        it("accepts the largest value whose item fits", () => {
          const value = "a".repeat(largestValueSize);

          expect(marshaller.store(key, value, reqOptions)).toEqual([encoder.encode(value), 0x0]);
        });

        it("rejects a value one byte larger", () => {
          const value = "a".repeat(largestValueSize + 1);

          const exception = raised(ValueOverMaxSize, () =>
            marshaller.store(key, value, reqOptions),
          );

          expect(exception.message).toBe(
            `Value for ${key} over max size: ${valueMaxBytes} <= ${valueMaxBytes + 1} ` +
              `(${value.length} value bytes + ${key.length} key bytes + ${overhead} item overhead)`,
          );
        });

        it("counts a longer key against the limit", () => {
          const value = "a".repeat(largestValueSize);

          expect(() => marshaller.store(`${key}k`, value, reqOptions)).toThrow(ValueOverMaxSize);
        });
      });
    }

    it("converts a String value_max_bytes in StringMarshaller", () => {
      const marshaller = new StringMarshaller({ valueMaxBytes: "2048" });

      expect(marshaller.valueMaxBytes).toBe(2048);
    });
  });

  describe("retrieve", () => {
    const marshaller = new ValueMarshaller({});
    const val = SecureRandom.hex(4096);
    const serializedValue = Marshal.dump(val);

    it("retrieves the value when the flags indicate the value is both compressed and serialized", () => {
      expect(marshaller.retrieve(Compressor.compress(serializedValue), 0x3)).toBe(val);
    });

    it("retrieves the value when the flags indicate the value is just compressed", () => {
      expect(bytes(marshaller.retrieve(Compressor.compress(val), 0x2))).toBe(val);
    });

    it("retrieves the value when the flags indicate the value is just serialized", () => {
      expect(marshaller.retrieve(serializedValue, 0x1)).toBe(val);
    });

    it("retrieves the value when the flags indicate the value is neither compressed nor serialized", () => {
      expect(bytes(marshaller.retrieve(encoder.encode(val), 0x0))).toBe(val);
    });
  });
});

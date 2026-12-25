import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Dalli, MarshalError, UnmarshalError } from "../../lib/dalli.js";
import { bytes } from "../helper.js";
import { Flags } from "../../lib/flags.js";
import { ValueSerializer, type RequestOptions } from "../../lib/protocol/value-serializer.js";

const encoder = new TextEncoder();
const rand = (max: number) => Math.floor(Math.random() * max);

function stubLogger(warn: (msg: string) => void): void {
  const old = Dalli.logger();
  Dalli.setLogger({ warn } as never);
  onTestFinished(() => void Dalli.setLogger(old));
}

function stubMarshal(method: "dump" | "load", error: Error): void {
  const stub = vi.spyOn(Marshal, method).mockImplementation(() => {
    throw error;
  });
  onTestFinished(() => void stub.mockRestore());
}

function raised(error: new (message: string) => Error, block: () => unknown): Error {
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
}

describe("Dalli::Protocol::ValueSerializer", () => {
  describe("marshal security warning", () => {
    beforeEach(() => {
      ValueSerializer["_marshalWarningLogged"] = false;
    });

    it("logs a warning when using default Marshal serializer", () => {
      let warningLogged = false;
      stubLogger((msg) => {
        if (msg.includes("SECURITY WARNING")) warningLogged = true;
      });

      new ValueSerializer({});

      expect(warningLogged, "Expected security warning to be logged").toBeTruthy();
    });

    it("only logs the warning once per process", () => {
      let warnCount = 0;
      stubLogger((msg) => {
        if (msg.includes("SECURITY WARNING")) warnCount += 1;
      });

      new ValueSerializer({});
      new ValueSerializer({});
      new ValueSerializer({});

      expect(warnCount, "Expected warning to be logged only once").toBe(1);
    });

    it("does not log warning when custom serializer is specified", () => {
      let warningLogged = false;
      stubLogger((msg) => {
        if (msg.includes("SECURITY WARNING")) warningLogged = true;
      });

      new ValueSerializer({ serializer: {} });

      expect(
        warningLogged,
        "Expected no security warning when custom serializer specified",
      ).toBeFalsy();
    });

    it("does not log warning when silence_marshal_warning is true", () => {
      let warningLogged = false;
      stubLogger((msg) => {
        if (msg.includes("SECURITY WARNING")) warningLogged = true;
      });

      new ValueSerializer({ silenceMarshalWarning: true });

      expect(
        warningLogged,
        "Expected no security warning when silence_marshal_warning is true",
      ).toBeFalsy();
    });
  });

  describe("options", () => {
    describe("serializer", () => {
      describe("when the serializer option is unspecified", () => {
        it("defaults to Marshal", () => {
          const subject = new ValueSerializer({});

          expect(subject.serializer().dump("value")).toEqual(Marshal.dump("value"));
        });
      });

      describe("when the serializer option is explicitly specified", () => {
        it("uses the explicit option", () => {
          const dummySerializer = {};
          const subject = new ValueSerializer({ serializer: dummySerializer });

          expect(subject.serializer()).toBe(dummySerializer);
        });
      });
    });
  });

  describe("store", () => {
    let bitflags: number;
    let serializedDummy: string;
    let serializer: { dump: ReturnType<typeof vi.fn> };
    let vs: ValueSerializer;
    let rawValue: object;

    beforeEach(() => {
      bitflags = rand(32);
      serializedDummy = SecureRandom.hex(8);
      serializer = { dump: vi.fn(() => serializedDummy) };
      vs = new ValueSerializer({ serializer });
      rawValue = new Object();
    });

    function assertSerializes(reqOptions: RequestOptions): void {
      const [val, newbitflags] = vs.store(rawValue, reqOptions, bitflags);

      expect(val).toEqual(encoder.encode(serializedDummy));
      expect(newbitflags).toBe(bitflags | 0x1);
      expect(serializer.dump.mock.calls).toEqual([[rawValue]]);
    }

    describe("when the request options are nil", () => {
      it("serializes the value", () => {
        assertSerializes(null);
      });
    });

    describe("when the request options do not specify a value for the :raw key", () => {
      it("serializes the value", () => {
        assertSerializes({ other: SecureRandom.hex(4) });
      });
    });

    describe("when the request options value for the :raw key is false", () => {
      it("serializes the value", () => {
        assertSerializes({ raw: false });
      });
    });

    describe("when the request options value for the :raw key is true", () => {
      const reqOptions = { raw: true };

      describe("with a string value", () => {
        it("returns the string without serialization", () => {
          const stringValue = "test string value";
          const [val, newbitflags] = vs.store(stringValue, reqOptions, bitflags);

          expect(val).toEqual(encoder.encode(stringValue));
          expect(newbitflags).toBe(bitflags);
          expect(serializer.dump).not.toHaveBeenCalled();
        });
      });

      describe("with a nil value", () => {
        it("raises MarshalError", () => {
          const error = raised(MarshalError, () => vs.store(null, reqOptions, bitflags));

          expect(error.message).toMatch(/raw mode requires string values/);
          expect(error.message).toMatch(/NilClass/);
        });
      });

      describe("with a non-string value", () => {
        it("raises MarshalError", () => {
          const error = raised(MarshalError, () =>
            vs.store(new (class Object {})(), reqOptions, bitflags),
          );

          expect(error.message).toMatch(/raw mode requires string values/);
          expect(error.message).toMatch(/Object/);
        });
      });

      describe("with an integer value", () => {
        it("raises MarshalError", () => {
          const error = raised(MarshalError, () => vs.store(123, reqOptions, bitflags));

          expect(error.message).toMatch(/raw mode requires string values/);
          expect(error.message).toMatch(/Integer/);
        });
      });
    });

    describe("when serialization raises a TimeoutError", () => {
      it("reraises the Timeout::Error", () => {
        const errorMessage = SecureRandom.hex(10);
        stubMarshal("dump", new Timeout.Error(errorMessage));
        vs = new ValueSerializer({ serializer: Marshal });
        const exception = raised(Timeout.Error, () => vs.store(rawValue, {}, bitflags));

        expect(exception.message).toBe(errorMessage);
      });
    });

    for (let i = 0; i < 2; i++) {
      describe("when serialization raises an Error that is not a TimeoutError", () => {
        it("translates that into a MarshalError", () => {
          const errorMessage = SecureRandom.hex(10);
          stubMarshal("dump", new StandardError(errorMessage));
          vs = new ValueSerializer({ serializer: Marshal });
          const exception = raised(MarshalError, () => vs.store(rawValue, {}, bitflags));

          expect(exception.message).toBe(errorMessage);
        });
      });
    }
  });

  describe("retrieve", () => {
    const rawValue = encoder.encode(SecureRandom.hex(8));

    function unmarshalCause(value: unknown): Error {
      const vs = new ValueSerializer({ serializer: Marshal });
      return raised(UnmarshalError, () => vs.retrieve(value as Uint8Array, Flags.SERIALIZED))
        .cause as Error;
    }

    describe("when the bitflags do not specify serialization", () => {
      it("should return the value without deserializing", () => {
        const serializer = { load: vi.fn() };
        const vs = new ValueSerializer({ serializer });
        let bitflags = rand(32);
        bitflags &= 0xfffe;

        expect(bitflags & 0x1).toBe(0);
        expect(bytes(vs.retrieve(rawValue, bitflags))).toBe(bytes(rawValue));
        expect(serializer.load).not.toHaveBeenCalled();
      });
    });

    describe("when the bitflags specify serialization", () => {
      it("should deserialize the value", () => {
        const deserializedDummy = SecureRandom.hex(8);
        const serializer = { load: vi.fn(() => deserializedDummy) };
        const vs = new ValueSerializer({ serializer });
        let bitflags = rand(32);
        bitflags |= 0x1;

        expect(bitflags & 0x1).toBe(0x1);
        expect(vs.retrieve(rawValue, bitflags)).toBe(deserializedDummy);
        expect(serializer.load.mock.calls).toEqual([[rawValue]]);
      });
    });

    describe("when deserialization raises a TypeError for needs to have method `_load", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const errorMessage = "needs to have method `_load'";
        stubMarshal("load", new TypeError(errorMessage));

        expect(unmarshalCause(rawValue).message).toBe(errorMessage);
      });
    });

    describe("when deserialization raises a TypeError for exception class/object expected", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const errorMessage = "exception class/object expected";
        stubMarshal("load", new TypeError(errorMessage));

        expect(unmarshalCause(rawValue).message).toBe(errorMessage);
      });
    });

    describe("when deserialization raises an TypeError for an instance of IO needed", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        expect(unmarshalCause(new Object()).message).toBe("instance of IO needed");
      });
    });

    describe("when deserialization raises an TypeError for an incompatible marshal file format (can't be read)", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const cause = unmarshalCause(encoder.encode('{"a":"b"}'));

        expect(
          cause.message.startsWith("incompatible marshal file format (can't be read)"),
        ).toBeTruthy();
      });
    });

    describe("when deserialization raises a NameError for an uninitialized constant", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const errorMessage = "uninitialized constant Ddd";
        stubMarshal("load", new NameError(errorMessage));

        expect(unmarshalCause(rawValue).message.startsWith(errorMessage)).toBeTruthy();
      });
    });

    describe("when deserialization raises an ArgumentError for an undefined class", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const cause = unmarshalCause(encoder.encode("\x04\bo:\x15NonexistentClass\x00"));

        expect(cause.message).toBe("undefined class/module NonexistentClass");
      });
    });

    describe("when deserialization raises an ArgumentError for marshal data too short", () => {
      it("raises UnmarshalError on uninitialized constant", () => {
        const cause = unmarshalCause(encoder.encode("\x04\bo:\vObj"));

        expect(cause.message).toBe("marshal data too short");
      });
    });

    describe("when using the default serializer", () => {
      it("properly deserializes the serialized value", () => {
        const deserializedValue = SecureRandom.hex(1024);
        const vs = new ValueSerializer({});

        expect(vs.retrieve(Marshal.dump(deserializedValue), Flags.SERIALIZED)).toBe(
          deserializedValue,
        );
      });

      it("raises UnmarshalError for non-serialized data", () => {
        const vs = new ValueSerializer({});

        expect(() => vs.retrieve(":not_serialized_value" as never, Flags.SERIALIZED)).toThrow(
          UnmarshalError,
        );
      });
    });
  });

  describe("string_fastpath", () => {
    const utf8String = "héllø";
    const binaryString = new Uint8Array([0x00, 0xff]);
    const anybits = (flags: number, bits: number) => (flags & bits) !== 0;

    describe("client-level option", () => {
      it("is disabled by default", () => {
        const vs = new ValueSerializer({ silenceMarshalWarning: true });
        const [, flags] = vs.store(utf8String, null, 0);

        expect(anybits(flags, Flags.SERIALIZED)).toBeTruthy();
        expect(anybits(flags, Flags.UTF8)).toBeFalsy();
      });

      it("bypasses the serializer for UTF-8 strings when enabled", () => {
        const vs = new ValueSerializer({ stringFastpath: true, silenceMarshalWarning: true });
        const [value, flags] = vs.store(utf8String, null, 0);

        expect(value).toEqual(encoder.encode(utf8String));
        expect(anybits(flags, Flags.UTF8)).toBeTruthy();
        expect(anybits(flags, Flags.SERIALIZED)).toBeFalsy();
      });

      it("bypasses the serializer for binary strings when enabled", () => {
        const vs = new ValueSerializer({ stringFastpath: true, silenceMarshalWarning: true });
        const [value, flags] = vs.store(binaryString, null, 0);

        expect(value).toBe(binaryString);
        expect(anybits(flags, Flags.UTF8)).toBeFalsy();
        expect(anybits(flags, Flags.SERIALIZED)).toBeFalsy();
      });
    });

    describe("per-request option overrides client-level option", () => {
      it("per-request true overrides client-level false", () => {
        const vs = new ValueSerializer({ stringFastpath: false, silenceMarshalWarning: true });
        const [value, flags] = vs.store(utf8String, { stringFastpath: true }, 0);

        expect(value).toEqual(encoder.encode(utf8String));
        expect(anybits(flags, Flags.UTF8)).toBeTruthy();
        expect(anybits(flags, Flags.SERIALIZED)).toBeFalsy();
      });

      it("per-request false overrides client-level true", () => {
        const vs = new ValueSerializer({ stringFastpath: true, silenceMarshalWarning: true });
        const [, flags] = vs.store(utf8String, { stringFastpath: false }, 0);

        expect(anybits(flags, Flags.SERIALIZED)).toBeTruthy();
        expect(anybits(flags, Flags.UTF8)).toBeFalsy();
      });
    });
  });
});

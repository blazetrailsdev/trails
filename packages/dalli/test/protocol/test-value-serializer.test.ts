import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { MarshalError, UnmarshalError } from "../../lib/dalli.js";
import { bytes } from "../helper.js";
import { Flags } from "../../lib/flags.js";
import { ValueSerializer } from "../../lib/protocol/value-serializer.js";

const encoder = new TextEncoder();
const rand = (max: number) => Math.floor(Math.random() * max);

function stubMarshal(method: "dump" | "load", error: Error): void {
  const stub = vi.spyOn(Marshal, method).mockImplementation(() => {
    throw error;
  });
  onTestFinished(() => void stub.mockRestore());
}

function raised(error: new (message: string) => Error, block: () => unknown): Error {
  let exception!: Error;
  expect(() => {
    try {
      block();
    } catch (e) {
      throw (exception = e as Error);
    }
  }).toThrow(error);
  return exception;
}

describe("Dalli::Protocol::ValueSerializer", () => {
  describe("marshal security warning", () => {
    let ValueSerializer: typeof import("../../lib/protocol/value-serializer.js").ValueSerializer;
    const warn = vi.fn();
    const warnCount = () =>
      warn.mock.calls.filter(([msg]) => msg.includes("SECURITY WARNING")).length;

    beforeEach(async () => {
      vi.resetModules();
      ({ ValueSerializer } = await import("../../lib/protocol/value-serializer.js"));
      const { Dalli } = await import("../../lib/dalli.js");
      Dalli.setLogger({ warn: warn.mockClear() } as never);
    });

    it("logs a warning when using default Marshal serializer", () => {
      new ValueSerializer({});
      expect(warn).toHaveBeenCalled();
      expect(warnCount() > 0, "Expected security warning to be logged").toBeTruthy();
    });

    it("only logs the warning once per process", () => {
      new ValueSerializer({});
      new ValueSerializer({});
      new ValueSerializer({});
      expect(warnCount(), "Expected warning to be logged only once").toBe(1);
    });

    it("does not log warning when custom serializer is specified", () => {
      new ValueSerializer({ serializer: {} });
      expect(warnCount() > 0).toBeFalsy();
    });

    it("does not log warning when silence_marshal_warning is true", () => {
      new ValueSerializer({ silenceMarshalWarning: true });
      expect(warnCount() > 0).toBeFalsy();
    });
  });

  describe("options", () => {
    describe("serializer", () => {
      describe("when the serializer option is unspecified", () => {
        it("defaults to Marshal", () => {
          const subject = new ValueSerializer({});
          expect(subject.serializer()).toBe(ValueSerializer.DEFAULTS.serializer);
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
    let serializer: { dump: ReturnType<typeof vi.fn<() => string>> };
    let vs: ValueSerializer;
    let rawValue: object;

    beforeEach(() => {
      bitflags = rand(32);
      serializedDummy = SecureRandom.hex(8);
      serializer = { dump: vi.fn(() => serializedDummy) };
      vs = new ValueSerializer({ serializer });
      rawValue = new Object();
    });

    describe("when the request options are nil", () => {
      it("serializes the value", () => {
        const [val, newbitflags] = vs.store(rawValue, null, bitflags);
        expect(val).toEqual(encoder.encode(serializedDummy));
        expect(newbitflags).toBe(bitflags | 0x1);
        expect(serializer.dump).toHaveBeenCalledWith(rawValue);
      });
    });

    describe("when the request options do not specify a value for the :raw key", () => {
      it("serializes the value", () => {
        const options: Record<string, unknown> = { other: SecureRandom.hex(4) };
        const [val, newbitflags] = vs.store(rawValue, options, bitflags);
        expect(val).toEqual(encoder.encode(serializedDummy));
        expect(newbitflags).toBe(bitflags | 0x1);
        expect(serializer.dump).toHaveBeenCalledWith(rawValue);
      });
    });

    describe("when the request options value for the :raw key is false", () => {
      it("serializes the value", () => {
        const [val, newbitflags] = vs.store(rawValue, { raw: false }, bitflags);
        expect(val).toEqual(encoder.encode(serializedDummy));
        expect(newbitflags).toBe(bitflags | 0x1);
        expect(serializer.dump).toHaveBeenCalledWith(rawValue);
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

    describe("when serialization raises an Error that is not a TimeoutError", () => {
      it("translates that into a MarshalError", () => {
        const errorMessage = SecureRandom.hex(10);
        stubMarshal("dump", new StandardError(errorMessage));
        vs = new ValueSerializer({ serializer: Marshal });
        const exception = raised(MarshalError, () => vs.store(rawValue, {}, bitflags));
        expect(exception.message).toBe(errorMessage);
      });
    });

    describe("when serialization raises an Error that is not a TimeoutError", () => {
      it("translates that into a MarshalError", () => {
        const errorMessage = SecureRandom.hex(10);
        stubMarshal("dump", new StandardError(errorMessage));
        vs = new ValueSerializer({ serializer: Marshal });
        const exception = raised(MarshalError, () => vs.store(rawValue, {}, bitflags));
        expect(exception.message).toBe(errorMessage);
      });
    });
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
        const vs = new ValueSerializer({ serializer: {} });
        let bitflags = rand(32);
        bitflags &= 0xfffe;
        expect(bitflags & 0x1).toBe(0);
        expect(bytes(vs.retrieve(rawValue, bitflags))).toBe(bytes(rawValue));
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
        expect(serializer.load).toHaveBeenCalledWith(rawValue);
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

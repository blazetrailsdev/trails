import { describe, it, expect } from "vitest";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { ForbiddenClass } from "../../../lib/encryption/errors.js";
import { Message } from "../../../lib/encryption/message.js";
import { Properties } from "../../../lib/encryption/properties.js";

describe("ActiveRecord::Encryption::Properties (trails)", () => {
  it("generates a reader and a writer for every DEFAULT_PROPERTIES entry", () => {
    expect(Object.keys(Properties.DEFAULT_PROPERTIES)).toEqual([
      "encryptedDataKey",
      "encryptedDataKeyId",
      "compressed",
      "iv",
      "authTag",
      "encoding",
    ]);

    for (const [name, key] of Object.entries(Properties.DEFAULT_PROPERTIES)) {
      const props = new Properties();
      (props as unknown as Record<string, unknown>)[name] = "some value";
      expect(props.get(Symbol.for(key))).toBe("some value");
      expect((props as unknown as Record<string, unknown>)[name]).toBe("some value");
    }
  });

  it("stores a Symbol value", () => {
    const props = new Properties();
    props.set(Symbol.for("kind"), Symbol.for("a"));
    expect(props.get(Symbol.for("kind"))).toBe(Symbol.for("a"));
  });

  it("reads and writes the encoding property through the 'e' key", () => {
    const props = new Properties();
    props.encoding = "US-ASCII";
    expect(props.encoding).toBe("US-ASCII");
    expect(props.get(Symbol.for("e"))).toBe("US-ASCII");
  });

  it("names the classes in its error by their paths", () => {
    expect(() => new Properties({ a: {} })).toThrow(
      "Can't store a Hash, only properties of type [String, ActiveRecord::Encryption::Message, Numeric, Integer, Float, BigDecimal, TrueClass, FalseClass, Symbol, NilClass] are allowed",
    );
    expect(rbModName(ForbiddenClass)).toBe("ActiveRecord::Encryption::Errors::ForbiddenClass");
    expect(() => new Message({ payload: 1 as never })).toThrow("Only string payloads allowed");
  });
});

import "../helper.js";
import { describe, expect, it } from "vitest";
import { pack } from "@blazetrails/ruby-compat/array";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { DalliError } from "../../lib/dalli.js";
import { KeyRegularizer } from "../../lib/protocol/key-regularizer.js";

const encoder = new TextEncoder();

describe("Dalli::Protocol::Meta::KeyRegularizer", () => {
  describe(".required?", () => {
    it("flags exactly the ASCII bytes that are control characters or whitespace", () => {
      for (let byte = 0; byte <= 127; byte++) {
        const key = `a${String.fromCharCode(byte)}b`;

        expect(KeyRegularizer.isRequired(key), `byte 0x${byte.toString(16)}`).toBe(
          /[\p{Cc}\s]/u.test(key),
        );
      }
    });

    it("returns false for simple ASCII keys", () => {
      expect(KeyRegularizer.isRequired("simple_key_123")).toBeFalsy();
    });

    it("returns false for ASCII keys with special characters", () => {
      expect(KeyRegularizer.isRequired("key:with:colons-and_underscores.and.dots")).toBeFalsy();
    });

    it("returns true for keys with spaces", () => {
      expect(KeyRegularizer.isRequired("key with spaces")).toBeTruthy();
    });

    it("returns true for keys with tabs", () => {
      expect(KeyRegularizer.isRequired("key\twith\ttabs")).toBeTruthy();
    });

    it("returns true for keys with newlines", () => {
      expect(KeyRegularizer.isRequired("key\nwith\nnewlines")).toBeTruthy();
    });

    it("returns true for non-ASCII keys (Unicode)", () => {
      expect(KeyRegularizer.isRequired("clé_française")).toBeTruthy();
    });

    it("returns true for emoji keys", () => {
      expect(KeyRegularizer.isRequired("user:🎉:profile")).toBeTruthy();
    });

    it("handles empty keys", () => {
      expect(KeyRegularizer.isRequired("")).toBeFalsy();
    });

    it("returns true for keys with embedded NUL bytes", () => {
      expect(KeyRegularizer.isRequired("foo\x00bar")).toBeTruthy();
    });

    it("returns true for keys with a non-NUL control byte (e.g. ESC)", () => {
      expect(KeyRegularizer.isRequired("foo\x1Bbar")).toBeTruthy();
    });

    it("returns true for keys containing DEL (0x7F)", () => {
      expect(KeyRegularizer.isRequired("foo\x7Fbar")).toBeTruthy();
    });

    it("returns true for every C0 control byte and DEL", () => {
      for (const byte of [...Array(0x20).keys(), 0x7f]) {
        const key = `foo${String.fromCharCode(byte)}bar`;

        expect(
          KeyRegularizer.isRequired(key),
          `byte 0x${byte.toString(16)} was not caught`,
        ).toBeTruthy();
      }
    });
  });

  describe(".encode", () => {
    it("returns the key encoded in base64 with no padding for simple ASCII keys", () => {
      const key = "clé_française";

      expect(KeyRegularizer.encode(key)).toBe("Y2zDqV9mcmFuw6dhaXNl");
    });
  });

  describe(".decode", () => {
    it("decodes base64 key", () => {
      const originalKey = "key with spaces";
      const encodedKey = pack([encoder.encode(originalKey)], "m0");

      expect(KeyRegularizer.decode(encodedKey)).toBe(originalKey);
    });

    it("forces UTF-8 encoding on decoded keys", () => {
      const originalKey = "clé_française";
      const encodedKey = pack([encoder.encode(originalKey)], "m0");

      const result = KeyRegularizer.decode(encodedKey);

      expect(rbObjEncoding(result)).toBe(Encoding.UTF_8);
      expect(result).toBe(originalKey);
    });

    it("handles emoji keys", () => {
      const originalKey = "user:🚀:data";
      const encodedKey = pack([encoder.encode(originalKey)], "m0");

      const result = KeyRegularizer.decode(encodedKey);

      expect(rbObjEncoding(result)).toBe(Encoding.UTF_8);
      expect(result).toBe(originalKey);
    });

    it("raises DalliError for a key that is not valid base64", () => {
      for (const encodedKey of ["!!!", "ZW1", "ZW1 wdHk="]) {
        expect(() => KeyRegularizer.decode(encodedKey), encodedKey).toThrow(DalliError);
      }
    });
  });

  describe("roundtrip", () => {
    it("encode then decode returns original key with whitespace", () => {
      const originalKey = "key with\twhitespace\ncharacters";
      expect(KeyRegularizer.decode(KeyRegularizer.encode(originalKey))).toBe(originalKey);
    });

    it("encode then decode returns original Unicode key", () => {
      const originalKey = "日本語キー";
      expect(KeyRegularizer.decode(KeyRegularizer.encode(originalKey))).toBe(originalKey);
    });

    it("encode then decode returns original mixed content key", () => {
      const originalKey = "user:日本語:profile 🎉";
      expect(KeyRegularizer.decode(KeyRegularizer.encode(originalKey))).toBe(originalKey);
    });

    it("encode then decode returns original key with an embedded NUL byte", () => {
      const originalKey = "foo\x00bar";
      expect(KeyRegularizer.decode(KeyRegularizer.encode(originalKey))).toBe(originalKey);
    });

    it("encode then decode returns original key with a non-NUL control byte", () => {
      const originalKey = "foo\x1Bbar";
      expect(KeyRegularizer.decode(KeyRegularizer.encode(originalKey))).toBe(originalKey);
    });
  });
});

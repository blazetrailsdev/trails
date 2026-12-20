import { describe, expect, it } from "vitest";
import { pack } from "@blazetrails/ruby-compat/array";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { DalliError } from "../../lib/dalli.js";
import { KeyRegularizer } from "../../lib/protocol/key-regularizer.js";

const encoder = new TextEncoder();

describe("Dalli::Protocol::Meta::KeyRegularizer", () => {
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
    for (const [name, originalKey] of [
      [
        "encode then decode returns original key with whitespace",
        "key with\twhitespace\ncharacters",
      ],
      ["encode then decode returns original Unicode key", "日本語キー"],
      ["encode then decode returns original mixed content key", "user:日本語:profile 🎉"],
      ["encode then decode returns original key with an embedded NUL byte", "foo\x00bar"],
      ["encode then decode returns original key with a non-NUL control byte", "foo\x1Bbar"],
    ]) {
      it(name, () => {
        const encodedKey = KeyRegularizer.encode(originalKey);
        const decodedKey = KeyRegularizer.decode(encodedKey);

        expect(decodedKey).toBe(originalKey);
      });
    }
  });
});

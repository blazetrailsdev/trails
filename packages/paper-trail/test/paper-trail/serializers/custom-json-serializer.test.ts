import { describe, expect, it } from "vitest";
import "../../spec-helper.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { CustomJsonSerializer } from "../../support/custom-json-serializer.js";

describe("CustomJsonSerializer", () => {
  describe(".load", () => {
    it("deserializes, removing pairs with blank keys or values", () => {
      const hash = { key1: "banana", tkey: null, "": "foo" };
      expect(CustomJsonSerializer.load(ActiveSupportJSON.encode(hash))).toEqual({ key1: "banana" });
    });
  });

  describe(".dump", () => {
    it("serializes to JSON, removing pairs with nil values", () => {
      const hash = { key1: "banana", tkey: null, "": "foo" };
      expect(CustomJsonSerializer.dump(hash)).toBe('{"key1":"banana","":"foo"}');
    });
  });
});

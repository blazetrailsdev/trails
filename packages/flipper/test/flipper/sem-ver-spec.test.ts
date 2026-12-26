import { encode } from "@blazetrails/ruby-compat/string/encode";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.SemVer;

describe("Flipper::SemVer", () => {
  describe(".parse", () => {
    it("returns nil for strings with invalid bytes or encodings that aren't ASCII compatible", () => {
      const bytes = Uint8Array.from("2.1.0\xFF", (character) => character.charCodeAt(0));
      expect(describedClass.parse(forceEncoding(bytes, "UTF-8"))).toBeNull();
      expect(describedClass.parse(encode("2.1.0", "UTF-16LE"))).toBeNull();
    });

    it("returns nil for values that aren't strings", () => {
      expect(describedClass.parse(null)).toBeNull();
      expect(describedClass.parse(123)).toBeNull();
    });
  });
});

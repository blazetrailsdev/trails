import { describe, expect, it } from "vitest";
import { rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { PoroClass } from "../../auth-sanitizer/support/poro-class.js";

describe("OAuth2::AUTH_SANITIZER::ThingFilter", () => {
  describe("#initialize", () => {
    // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)".
    it.skip("does not freeze caller-owned string inputs", () => {});

    // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)".
    it.skip("does not track later in-place mutation of original string inputs", () => {});
  });

  describe("FilteredAttributes integration", () => {
    const instance = new PoroClass("super-secret", "bolt");

    it("filters configured attributes in inspect", () => {
      expect(instance.inspect()).toContain("@secret=[FILTERED]");
      expect(instance.inspect()).toContain('@name="bolt"');
    });

    it("can be duplicated", () => {
      const copy = rbObjDup(instance);
      expect(copy).not.toBe(instance);
      expect(copy.inspect()).toContain("@secret=[FILTERED]");
      expect(copy.inspect()).toContain('@name="bolt"');
    });

    it("can be cloned", () => {
      const copy = rbObjClone(instance);
      expect(copy).not.toBe(instance);
      expect(copy.inspect()).toContain("@secret=[FILTERED]");
      expect(copy.inspect()).toContain('@name="bolt"');
    });
  });
});

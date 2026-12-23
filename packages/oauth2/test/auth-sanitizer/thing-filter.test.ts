import { describe, expect, it } from "vitest";
import { include, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { AUTH_SANITIZER as Sanitizer } from "../../lib/auth-sanitizer.js";
import type { FilteredAttributes } from "../../lib/auth-sanitizer/filtered-attributes.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface PoroClass extends FilteredAttributes {}
class PoroClass {
  declare static filteredAttributes: (...attributes: string[]) => void;
  declare static filteredAttributeNames: () => string[];

  constructor(
    readonly secret: string,
    readonly name: string,
  ) {
    this._thingFilter = new Sanitizer.ThingFilter(PoroClass.filteredAttributeNames(), {
      label: Sanitizer.filteredLabel(),
    });
  }
}
include(PoroClass, Sanitizer.FilteredAttributes);
PoroClass.filteredAttributes("secret");

describe("Auth::Sanitizer::ThingFilter", () => {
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

import { describe, expect, it } from "vitest";
import { include, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import type { FilteredAttributes } from "../../../lib/filtered-attributes.js";
import { OAuth2 } from "../../../lib/oauth2.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface PoroClass extends FilteredAttributes {}
class PoroClass {
  declare static filteredAttributes: (...attributes: string[]) => void;
  declare static filteredAttributeNames: () => string[];

  constructor(
    readonly secret: string,
    readonly name: string,
  ) {
    this._thingFilter = new OAuth2.AUTH_SANITIZER.ThingFilter(PoroClass.filteredAttributeNames(), {
      label: OAuth2.AUTH_SANITIZER.filteredLabel(),
    });
  }
}
include(PoroClass, OAuth2.AUTH_SANITIZER.FilteredAttributes);
PoroClass.filteredAttributes("secret");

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

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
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

describe("Auth::Sanitizer::FilteredAttributes", () => {
  let instance: PoroClass;
  beforeEach(() => {
    instance = new PoroClass("super-secret", "bolt");
  });

  describe("#inspect", () => {
    it("filters secret by default", () => {
      expect(PoroClass.filteredAttributeNames()).toContain("secret");
    });

    it("filters out the @secret value", () => {
      expect(instance.inspect()).toContain("@secret=[FILTERED]");
    });

    it("does not filter non-sensitive attributes", () => {
      expect(instance.inspect()).toContain('@name="bolt"');
    });

    it("keeps the inspect output shape provided by super", () => {
      expect(instance.inspect()).toSatisfy((actual: string) =>
        actual.startsWith(`#<${PoroClass.name}:0x`),
      );
      expect(instance.inspect()).toContain("@secret=[FILTERED]");
      expect(instance.inspect()).toContain('@name="bolt"');
    });

    describe("when sensitive values are nested in hash inspect output", () => {
      // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      interface DataClass extends FilteredAttributes {}
      class DataClass {
        declare static filteredAttributes: (...attributes: string[]) => void;
        declare static filteredAttributeNames: () => string[];

        constructor(readonly identityData: object) {
          this._thingFilter = new Sanitizer.ThingFilter(DataClass.filteredAttributeNames(), {
            label: Sanitizer.filteredLabel(),
          });
        }
      }
      include(DataClass, Sanitizer.FilteredAttributes);
      DataClass.filteredAttributes("password_digest");

      it("filters symbol labels", () => {
        const inspected = new DataClass({ ":id": 1, ":password_digest": "$2a$secret" }).inspect();

        expect(inspected).toContain("password_digest");
        expect(inspected).toMatch(/(?:password_digest:|:password_digest\s*=>)\s*\[FILTERED\]/);
        expect(inspected).not.toContain("$2a$secret");
      });

      it("filters string hash keys", () => {
        const inspected = new DataClass({ password_digest: "$2a$secret" }).inspect();

        expect(inspected).toMatch(/"password_digest"\s*=>\s*\[FILTERED\]/);
        expect(inspected).not.toContain("$2a$secret");
      });

      it("filters modern symbol key labels", () => {
        const inspected = new DataClass({ ":password_digest": "$2a$secret" }).inspect();

        /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- filtered_attributes_spec.rb:70 branches on the Ruby version's Hash#inspect */
        if (inspected.includes("password_digest:")) {
          expect(inspected).toContain("password_digest: [FILTERED]");
        } else {
          expect(inspected).toMatch(/:password_digest\s*=>\s*\[FILTERED\]/);
        }
        /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
        expect(inspected).not.toContain("$2a$secret");
      });

      it("only filters exact configured names", () => {
        try {
          DataClass.filteredAttributes("password");

          const inspected = new DataClass({
            ":password_digest": "$2a$secret",
            ":password": "plain",
          }).inspect();

          expect(inspected).toMatch(/(?:password:|:password\s*=>)\s*\[FILTERED\]/);
          expect(inspected).toContain("$2a$secret");
        } finally {
          DataClass.filteredAttributes("password_digest");
        }
      });
    });

    describe("when super inspect uses an unsupported custom shape", () => {
      class CustomBaseClass {
        constructor(readonly secret: string) {}

        inspect(): string {
          return `custom(secret -> "${this.secret}")`;
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      interface CustomClass extends FilteredAttributes {}
      class CustomClass extends CustomBaseClass {
        declare static filteredAttributes: (...attributes: string[]) => void;
        declare static filteredAttributeNames: () => string[];

        constructor(secret: string) {
          super(secret);
          this._thingFilter = new Sanitizer.ThingFilter(CustomClass.filteredAttributeNames(), {
            label: Sanitizer.filteredLabel(),
          });
        }
      }
      include(CustomClass, Sanitizer.FilteredAttributes);
      CustomClass.filteredAttributes("secret");

      it("leaves unsupported inspect output unchanged", () => {
        expect(new CustomClass("super-secret").inspect()).toBe('custom(secret -> "super-secret")');
      });
    });

    describe("when filter is changed", () => {
      let originalFilter: string[];
      beforeEach(() => {
        originalFilter = PoroClass.filteredAttributeNames();
        PoroClass.filteredAttributes("vanilla");
      });

      afterEach(() => {
        PoroClass.filteredAttributes(...originalFilter);
      });

      it("changes the filter", () => {
        expect(PoroClass.filteredAttributeNames()).toEqual(["vanilla"]);
      });

      it("does not filter out the @secret value for new instances", () => {
        const newInstance = new PoroClass("super-secret", "bolt");
        expect(newInstance.inspect()).toContain('@secret="super-secret"');
      });
    });

    describe("when filter is empty", () => {
      let originalFilter: string[];
      beforeEach(() => {
        originalFilter = PoroClass.filteredAttributeNames();
        PoroClass.filteredAttributes();
      });

      afterEach(() => {
        PoroClass.filteredAttributes(...originalFilter);
      });

      it("changes the filter", () => {
        expect(PoroClass.filteredAttributeNames()).toHaveLength(0);
      });

      it("does not filter out the @secret value for new instances", () => {
        const newInstance = new PoroClass("super-secret", "bolt");
        expect(newInstance.inspect()).toContain('@secret="super-secret"');
      });
    });

    describe("when filtered_label_provider changes after initialization", () => {
      beforeEach(() => {
        Sanitizer.filteredLabelProvider = () => "[REDACTED]";
      });

      afterEach(() => {
        Sanitizer.filteredLabelProvider = Sanitizer.DEFAULT_FILTERED_LABEL_PROVIDER;
      });

      it("keeps using the label captured at initialization", () => {
        expect(instance.inspect()).toContain("@secret=[FILTERED]");
        expect(instance.inspect()).not.toContain("@secret=[REDACTED]");
      });
    });

    describe("when no filtered_attributes have ever been declared on the class", () => {
      // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      interface BareClass extends FilteredAttributes {}
      class BareClass {
        declare static filteredAttributeNames: () => string[];

        constructor(readonly name: string) {
          this._thingFilter = new Sanitizer.ThingFilter(BareClass.filteredAttributeNames(), {
            label: Sanitizer.filteredLabel(),
          });
        }
      }
      include(BareClass, Sanitizer.FilteredAttributes);

      it("returns an empty array from filtered_attribute_names", () => {
        expect(BareClass.filteredAttributeNames()).toHaveLength(0);
      });

      it("does not redact any attributes in inspect", () => {
        const instance = new BareClass("bolt");
        expect(instance.inspect()).toContain('@name="bolt"');
      });
    });
  });
});

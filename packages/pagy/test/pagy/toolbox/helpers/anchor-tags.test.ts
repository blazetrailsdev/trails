import { beforeEach, describe, expect, it } from "vitest";

import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy, StubPagy } from "../../../helpers/stub.js";
import type { ALambda } from "../../../helpers/stub.js";

describe("Pagy anchor_tags", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    constructor({
      previous = null,
      nextPage = null,
    }: { previous?: number | null; nextPage?: unknown } = {}) {
      super({ previous, next: nextPage });
    }

    override aLambda(): ALambda {
      return (page, text, { ariaLabel = null } = {}) =>
        `LINK: page=${String(page)} text="${text as string}" label="${ariaLabel ?? ""}"`;
    }
  }

  let pagy: PagyClass;
  beforeEach(() => {
    pagy = new PagyClass();
  });

  describe("#previous_tag", () => {
    it("returns disabled tag when previous is nil", () => {
      pagy.previous = null;
      const tag = pagy.previousTag();

      expect(tag).toContain('aria-disabled="true"');
      expect(tag).toContain('role="link"');
      expect(tag).toContain("&lt;");
      expect(tag).toContain('aria-label="Previous"');
    });

    it("returns enabled tag when previous is set", () => {
      pagy.previous = 10;
      const tag = pagy.previousTag();

      expect(tag).toBe('LINK: page=10 text="&lt;" label="Previous"');
    });

    it("accepts custom text and aria_label", () => {
      pagy.previous = 10;
      const tag = pagy.previousTag({ text: "Back", ariaLabel: "Go Back" });

      expect(tag).toBe('LINK: page=10 text="Back" label="Go Back"');
    });

    it("accepts a custom lambda", () => {
      pagy.previous = 10;
      const customA: ALambda = (page, text) => `CUSTOM: ${String(page)}, ${text as string}`;
      const tag = pagy.previousTag(customA);

      expect(tag).toBe("CUSTOM: 10, &lt;");
    });
  });

  describe("#next_tag", () => {
    it("returns disabled tag when next is nil", () => {
      pagy.next = null;
      const tag = pagy.nextTag();

      expect(tag).toContain('aria-disabled="true"');
      expect(tag).toContain("&gt;");
      expect(tag).toContain('aria-label="Next"');
    });

    it("returns enabled tag when next is set", () => {
      pagy.next = 20;
      const tag = pagy.nextTag();

      expect(tag).toBe('LINK: page=20 text="&gt;" label="Next"');
    });

    it("accepts custom text and aria_label", () => {
      pagy.next = 20;
      const tag = pagy.nextTag({ text: "Forward", ariaLabel: "Go Forward" });

      expect(tag).toBe('LINK: page=20 text="Forward" label="Go Forward"');
    });
  });

  describe("Pagy::Keyset", () => {
    class KeysetPagyClass extends StubPagy {
      constructor({ nextPage = null }: { nextPage?: unknown } = {}) {
        super({ next: nextPage });
      }

      override aLambda(): ALambda {
        return (page, text, { ariaLabel = null } = {}) =>
          `LINK: page="${String(page)}" text="${text as string}" label="${ariaLabel ?? ""}"`;
      }

      override isKeyset(): boolean {
        return true;
      }

      override nextTag(...args: Parameters<StubPagy["nextTag"]>): string {
        return this.anchorTagFor("next", ...args);
      }
    }

    describe("#next_tag", () => {
      it("returns enabled tag when next is set", () => {
        const pagy = new KeysetPagyClass();
        pagy.next = "eyJpZCI6MzB9";
        expect(pagy.nextTag()).toBe('LINK: page="eyJpZCI6MzB9" text="&gt;" label="Next"');
      });
    });
  });
});

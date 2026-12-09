import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bulma_html_for", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    constructor({
      previous = null,
      nextPage = null,
    }: { previous?: number | null; nextPage?: number | null } = {}) {
      super({ previous, next: nextPage });
    }
  }

  const aLambda: ALambda = (page, text, { classes = null, ariaLabel = null } = {}) =>
    `LINK: page=${String(page)}, text="${text as string}", classes="${classes ?? ""}", aria_label="${ariaLabel ?? ""}"`;

  describe("previous link", () => {
    it("renders enabled link", () => {
      const pagy = new PagyClass({ previous: 10 });
      const html = pagy.bulmaHtmlFor("previous", aLambda);

      expect(html).toMatch(
        /^<li>LINK: page=10, text="&lt;", classes="pagination-previous", aria_label="Previous"<\/li>$/m,
      );
    });

    it("renders disabled link", () => {
      const pagy = new PagyClass({ previous: null });
      const html = pagy.bulmaHtmlFor("previous", aLambda);

      expect(html).toMatch(
        /<a role="link" class="pagination-previous" disabled aria-disabled="true" aria-label="Previous">&lt;<\/a>/,
      );
      expect(html).toMatch(/^<li>.*<\/li>$/);
    });
  });

  describe("next link", () => {
    it("renders enabled link", () => {
      const pagy = new PagyClass({ nextPage: 20 });
      const html = pagy.bulmaHtmlFor("next", aLambda);

      expect(html).toMatch(
        /^<li>LINK: page=20, text="&gt;", classes="pagination-next", aria_label="Next"<\/li>$/m,
      );
    });

    it("renders disabled link", () => {
      const pagy = new PagyClass({ nextPage: null });
      const html = pagy.bulmaHtmlFor("next", aLambda);

      expect(html).toMatch(
        /<a role="link" class="pagination-next" disabled aria-disabled="true" aria-label="Next">&gt;<\/a>/,
      );
      expect(html).toMatch(/^<li>.*<\/li>$/);
    });
  });
});

import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bootstrap_html_for", () => {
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
      const html = pagy.bootstrapHtmlFor("previous", aLambda);

      expect(html).toMatch(
        /^<li class="page-item previous">LINK: page=10, text="&lt;", classes="page-link", aria_label="Previous"<\/li>$/m,
      );
    });

    it("renders disabled link", () => {
      const pagy = new PagyClass({ previous: null });
      const html = pagy.bootstrapHtmlFor("previous", aLambda);

      expect(html).toMatch(
        /^<li class="page-item previous disabled"><a role="link" class="page-link" aria-disabled="true" aria-label="Previous">&lt;<\/a><\/li>$/m,
      );
    });
  });

  describe("next link", () => {
    it("renders enabled link", () => {
      const pagy = new PagyClass({ nextPage: 20 });
      const html = pagy.bootstrapHtmlFor("next", aLambda);

      expect(html).toMatch(
        /^<li class="page-item next">LINK: page=20, text="&gt;", classes="page-link", aria_label="Next"<\/li>$/m,
      );
    });

    it("renders disabled link", () => {
      const pagy = new PagyClass({ nextPage: null });
      const html = pagy.bootstrapHtmlFor("next", aLambda);

      expect(html).toMatch(
        /^<li class="page-item next disabled"><a role="link" class="page-link" aria-disabled="true" aria-label="Next">&gt;<\/a><\/li>$/m,
      );
    });
  });
});

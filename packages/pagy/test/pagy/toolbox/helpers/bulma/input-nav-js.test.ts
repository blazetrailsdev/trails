import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bulma_input_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    constructor({ page = 1, last = 10 } = {}) {
      super({ page, last });
    }

    override aLambda(): ALambda {
      return () => "LINK";
    }

    override bulmaHtmlFor(which: string): string {
      return `${which.toUpperCase()}_LINK`;
    }

    override wrapInputNavJs(html: string, classes: string): string {
      return `WRAP(${classes}|${html})`;
    }
  }

  const pagy = () => new PagyClass({ page: 5, last: 50 });

  it("renders bulma input nav", () => {
    const html = pagy().bulmaInputNavJs();

    expect(html).toMatch(/^WRAP\(pagy-bulma input-nav-js pagination\|/);

    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(
      /^<ul class="pagination-list">PREVIOUS_LINK<li class="pagination-link"><label>/,
    );
    expect(content).toMatch(/<\/label><\/li>NEXT_LINK<\/ul>$/);

    const expectedStyle =
      'style="text-align: center; width: 2rem; line-height: 1.2rem; border: none; border-radius: .25rem; padding: .0625rem; color: white; background-color: #485fc7;"';
    expect(content).toContain(expectedStyle);
    expect(content).toMatch(
      /<input name="page" type="number" min="1" max="50" value="5" aria-current="page"/,
    );

    expect(content).toMatch(/Page <input.*> of 50/);
  });

  it("accepts extra classes", () => {
    const html = pagy().bulmaInputNavJs({ classes: "my-class" });
    expect(html).toMatch(/^WRAP\(pagy-bulma input-nav-js my-class\|/);
  });
});

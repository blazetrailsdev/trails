import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bootstrap_input_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    constructor({ page = 1, last = 10 } = {}) {
      super({ page, last });
    }

    override aLambda(): ALambda {
      return () => "LINK";
    }

    override bootstrapHtmlFor(which: string): string {
      return `${which.toUpperCase()}_HTML`;
    }

    override wrapInputNavJs(html: string, classes: string): string {
      return `WRAP(${classes}|${html})`;
    }
  }

  const pagy = () => new PagyClass({ page: 5, last: 50 });

  it("renders bootstrap input nav", () => {
    const html = pagy().bootstrapInputNavJs();

    expect(html).toMatch(/^WRAP\(pagy-bootstrap input-nav-js\|/);

    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(
      /^<ul class="pagination">PREVIOUS_HTML<li class="page-item"><label class="page-link">/,
    );
    expect(content).toMatch(/<\/label><\/li>NEXT_HTML<\/ul>$/);

    const expectedStyle =
      'style="text-align: center; width: 2rem; padding: 0; border-radius: .25rem; border: none; display: inline-block;"';
    expect(content).toContain(expectedStyle);
    expect(content).toMatch(
      /<input name="page" type="number" min="1" max="50" value="5" aria-current="page"/,
    );
    expect(content).toContain('class="page-link active"');

    expect(content).toMatch(/Page <input.*> of 50/);
  });

  it("accepts extra classes", () => {
    const html = pagy().bootstrapInputNavJs({ classes: "justify-content-center" });
    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];
    expect(content).toMatch(/^<ul class="justify-content-center">/);
  });
});

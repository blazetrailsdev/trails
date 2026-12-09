import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bootstrap_series_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    wrapArgs: [Record<string, string>, string] | null = null;

    override aLambda(): ALambda {
      return (page, text = undefined, { classes = null } = {}) =>
        `LINK(${String(page)},${typeof text === "string" ? text : ""},${classes ?? ""})`;
    }

    override bootstrapHtmlFor(which: string): string {
      return `${which.toUpperCase()}_HTML`;
    }

    override wrapSeriesNavJs(tokens: Record<string, string>, classes: string): string {
      this.wrapArgs = [tokens, classes];
      return "WRAPPED_NAV";
    }
  }

  it("renders bootstrap series nav js", () => {
    const pagy = new PagyClass();
    const result = pagy.bootstrapSeriesNavJs();
    expect(result).toBe("WRAPPED_NAV");

    const [tokens, classes] = pagy.wrapArgs!;

    expect(classes).toBe("pagy-bootstrap series-nav-js");

    expect(tokens.before).toBe('<ul class="pagination">PREVIOUS_HTML');

    expect(tokens.anchor).toBe(
      `<li class="page-item">LINK(${Pagy.PAGE_TOKEN},${Pagy.LABEL_TOKEN},page-link)</li>`,
    );

    expect(tokens.current).toContain('class="page-item active"');
    expect(tokens.current).toContain('class="page-link"');
    expect(tokens.current).toContain(Pagy.LABEL_TOKEN);
    expect(tokens.current).toMatch(/^<li.*><a.*<\/a><\/li>$/);

    expect(tokens.gap).toContain('class="page-item gap disabled"');
    expect(tokens.gap).toContain('class="page-link"');
    expect(tokens.gap).toContain(Pagy.I18n.translate("pagy.gap"));

    expect(tokens.after).toBe("NEXT_HTML</ul>");
  });

  it("accepts extra classes", () => {
    const pagy = new PagyClass();
    pagy.bootstrapSeriesNavJs({ classes: "justify-content-center" });
    const [tokens] = pagy.wrapArgs!;

    expect(tokens.before).toMatch(/^<ul class="justify-content-center">/);
  });
});

import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";

describe("Pagy#bulma_series_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    wrapArgs: [Record<string, string>, string] | null = null;

    override aLambda(): ALambda {
      return (page, text = undefined, { classes = null } = {}) =>
        `LINK(${String(page)},${typeof text === "string" ? text : ""},${classes ?? ""})`;
    }

    override bulmaHtmlFor(which: string): string {
      return `${which.toUpperCase()}_HTML`;
    }

    override wrapSeriesNavJs(tokens: Record<string, string>, classes: string): string {
      this.wrapArgs = [tokens, classes];
      return "WRAPPED_NAV";
    }
  }

  it("renders bulma series nav js", () => {
    const pagy = new PagyClass();
    const result = pagy.bulmaSeriesNavJs();
    expect(result).toBe("WRAPPED_NAV");

    const [tokens, classes] = pagy.wrapArgs!;

    expect(classes).toBe("pagy-bulma series-nav-js pagination");

    expect(tokens.before).toBe('<ul class="pagination-list">PREVIOUS_HTML');

    expect(tokens.anchor).toBe(
      `<li>LINK(${Pagy.PAGE_TOKEN},${Pagy.LABEL_TOKEN},pagination-link)</li>`,
    );

    expect(tokens.current).toContain('class="pagination-link is-current"');
    expect(tokens.current).toContain(Pagy.LABEL_TOKEN);
    expect(tokens.current).toMatch(/^<li><a.*<\/a><\/li>$/);

    expect(tokens.gap).toContain('class="pagination-ellipsis"');
    expect(tokens.gap).toContain(Pagy.I18n.translate("pagy.gap"));
    expect(tokens.gap).toMatch(/^<li><span.*<\/span><\/li>$/);

    expect(tokens.after).toBe("NEXT_HTML</ul>");
  });

  it("accepts extra classes", () => {
    const pagy = new PagyClass();
    pagy.bulmaSeriesNavJs({ classes: "is-centered" });
    const [, classes] = pagy.wrapArgs!;
    expect(classes).toBe("pagy-bulma series-nav-js is-centered");
  });
});

import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";
import { raised } from "../../../../helpers/raised.js";

describe("Pagy#bulma_series_nav", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    override series(): (number | string)[] {
      return [1, "2", "gap"];
    }

    override aLambda(): ALambda {
      return (page, text = undefined, { classes = null } = {}) =>
        `LINK(${String(page)},${typeof text === "string" ? text : ""},${classes ?? ""})`;
    }

    override bulmaHtmlFor(which: string): string {
      return which === "previous" ? "PREV" : "NEXT";
    }

    override pageLabel(page: unknown): string {
      return `LABEL(${String(page)})`;
    }

    override wrapSeriesNav(html: string, classes: string): string {
      return `WRAP(${classes}|${html})`;
    }
  }

  it("renders bulma series nav", () => {
    const html = new PagyClass().bulmaSeriesNav();

    expect(html).toMatch(/^WRAP\(pagy-bulma series-nav pagination\|/);

    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(/^<ul class="pagination-list">PREV/);
    expect(content).toMatch(/NEXT<\/ul>$/);

    expect(content).toContain("<li>LINK(1,LABEL(1),pagination-link)</li>");

    expect(content).toContain(
      '<li><a role="link" class="pagination-link is-current" aria-current="page" aria-disabled="true">LABEL(2)</a></li>',
    );

    expect(content).toContain(
      `<li><span class="pagination-ellipsis">${Pagy.I18n.translate("pagy.gap")}</span></li>`,
    );
  });

  it("accepts extra classes", () => {
    const html = new PagyClass().bulmaSeriesNav({ classes: "is-centered" });
    expect(html).toMatch(/^WRAP\(pagy-bulma series-nav is-centered\|/);
  });

  it("raises InternalError for invalid series items", () => {
    const pagy = new PagyClass();
    pagy.series = () => [1.5];

    expect(() => pagy.bulmaSeriesNav()).toThrow(Pagy.InternalError);
    expect(raised(() => pagy.bulmaSeriesNav()).message).toMatch(
      /expected item types in series to be Integer, String or :gap; got 1.5/,
    );
  });
});

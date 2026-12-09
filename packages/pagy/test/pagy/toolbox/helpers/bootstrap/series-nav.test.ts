import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { NumericStubPagy } from "../../../../helpers/stub.js";
import type { ALambda } from "../../../../helpers/stub.js";
import { raised } from "../../../../helpers/raised.js";

describe("Pagy#bootstrap_series_nav", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    override series(): (number | string)[] {
      return [1, "2", "gap"];
    }

    override aLambda(): ALambda {
      return (page, text, options = {}) => {
        const { classes = null } = typeof text === "object" ? text : options;
        return `LINK(${String(page)},${classes ?? ""})`;
      };
    }

    override bootstrapHtmlFor(which: string): string {
      return which === "previous" ? "PREV" : "NEXT";
    }

    override pageLabel(page: unknown): string {
      return `LABEL(${String(page)})`;
    }

    override wrapSeriesNav(html: string, classes: string): string {
      return `WRAP(${classes}|${html})`;
    }
  }

  it("renders bootstrap series nav", () => {
    const html = new PagyClass().bootstrapSeriesNav();

    expect(html).toMatch(/^WRAP\(pagy-bootstrap series-nav\|/);

    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(/^<ul class="pagination">PREV/);
    expect(content).toMatch(/NEXT<\/ul>$/);

    expect(content).toContain('<li class="page-item">LINK(1,page-link)</li>');

    expect(content).toContain(
      '<li class="page-item active"><a role="link" class="page-link" aria-current="page" aria-disabled="true">LABEL(2)</a></li>',
    );

    expect(content).toContain(
      `<li class="page-item gap disabled"><a role="link" class="page-link" aria-disabled="true">${Pagy.I18n.translate("pagy.gap")}</a></li>`,
    );
  });

  it("accepts extra classes", () => {
    const html = new PagyClass().bootstrapSeriesNav({ classes: "justify-content-center" });
    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];
    expect(content).toMatch(/^<ul class="justify-content-center">/);
  });

  it("raises InternalError for invalid series items", () => {
    const pagy = new PagyClass();
    pagy.series = () => [1.5];

    expect(() => pagy.bootstrapSeriesNav()).toThrow(Pagy.InternalError);
    expect(raised(() => pagy.bootstrapSeriesNav()).message).toMatch(
      /expected item types in series to be Integer, String or :gap; got 1.5/,
    );
  });
});

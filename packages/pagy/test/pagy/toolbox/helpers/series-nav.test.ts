import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy } from "../../../helpers/stub.js";
import type { ALambda } from "../../../helpers/stub.js";
import { raised } from "../../../helpers/raised.js";

describe("Pagy#series_nav", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    override series(): (number | string)[] {
      return [1, "2", "gap"];
    }

    override previousTag(): string {
      return "PREV";
    }

    override nextTag(): string {
      return "NEXT";
    }

    override aLambda(): ALambda {
      return (page) => `LINK(${String(page)})`;
    }

    override pageLabel(page: unknown): string {
      return `LABEL(${String(page)})`;
    }

    override wrapSeriesNav(html: string, classes: string): string {
      return `NAV(${classes}|${html})`;
    }

    override bootstrapSeriesNav(): string {
      return "BOOTSTRAP_NAV";
    }
  }

  it("delegates to specific style if provided", () => {
    expect(new PagyClass().seriesNav("bootstrap")).toBe("BOOTSTRAP_NAV");
  });

  it("renders standard series nav", () => {
    const html = new PagyClass().seriesNav();

    expect(html).toMatch(/^NAV\(pagy series-nav\|/);

    const content = /NAV\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(/^PREV/);
    expect(content).toMatch(/NEXT$/);

    expect(content).toContain("LINK(1)");

    expect(content).toContain(
      '<a role="link" aria-disabled="true" aria-current="page">LABEL(2)</a>',
    );

    expect(content).toContain(
      `<a role="separator" aria-disabled="true">${Pagy.I18n.translate("pagy.gap")}</a>`,
    );
  });

  it("raises InternalError for invalid series items", () => {
    const pagy = new PagyClass();
    pagy.series = () => [1.5];

    expect(() => pagy.seriesNav()).toThrow(Pagy.InternalError);
    expect(raised(() => pagy.seriesNav()).message).toMatch(
      /expected item types in series to be Integer, String or :gap; got 1.5/,
    );
  });
});

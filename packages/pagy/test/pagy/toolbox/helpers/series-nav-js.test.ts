import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy } from "../../../helpers/stub.js";
import type { ALambda } from "../../../helpers/stub.js";

describe("Pagy#series_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    wrapArgs: [Record<string, string>, string] | null = null;

    override aLambda(): ALambda {
      return (page, text = undefined) =>
        `LINK(${String(page)},${typeof text === "string" ? text : ""})`;
    }

    override previousTag(): string {
      return "PREV";
    }

    override nextTag(): string {
      return "NEXT";
    }

    override wrapSeriesNavJs(tokens: Record<string, string>, classes: string): string {
      this.wrapArgs = [tokens, classes];
      return "WRAPPED_NAV";
    }

    override bootstrapSeriesNavJs(): string {
      return "BOOTSTRAP_NAV_JS";
    }
  }

  it("delegates to specific style if provided", () => {
    expect(new PagyClass().seriesNavJs("bootstrap")).toBe("BOOTSTRAP_NAV_JS");
  });

  it("constructs tokens and calls wrap_series_nav_js", () => {
    const pagy = new PagyClass();
    const result = pagy.seriesNavJs();

    expect(result).toBe("WRAPPED_NAV");

    const [tokens, classes] = pagy.wrapArgs!;

    expect(classes).toBe("pagy series-nav-js");

    expect(tokens.before).toBe("PREV");
    expect(tokens.after).toBe("NEXT");

    expect(tokens.anchor).toBe(`LINK(${Pagy.PAGE_TOKEN},${Pagy.LABEL_TOKEN})`);

    expect(tokens.current).toContain(Pagy.LABEL_TOKEN);
    expect(tokens.current).toContain('aria-current="page"');

    expect(tokens.gap).toContain(Pagy.I18n.translate("pagy.gap"));
    expect(tokens.gap).toContain('role="separator"');
  });
});

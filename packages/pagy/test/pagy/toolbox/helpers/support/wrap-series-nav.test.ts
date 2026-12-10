import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { StubPagy } from "../../../../helpers/stub.js";

describe("Pagy#wrap_series_nav", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    _keynav: boolean;

    constructor({ keynav = false } = {}) {
      super();
      this._keynav = keynav;
      this._update = ["update_info"];
    }

    override navAriaLabelAttribute({
      ariaLabel = null,
    }: { ariaLabel?: string | null } = {}): string {
      return `aria-label="${ariaLabel || "default"}"`;
    }

    override dataPagyAttribute(...args: unknown[]): string {
      return `data-pagy="${args.join("-")}"`;
    }

    override isKeynav(): boolean {
      return this._keynav;
    }
  }

  it("wraps html with standard attributes", () => {
    const pagy = new PagyClass({ keynav: false });
    const html = pagy.wrapSeriesNav("INNER", "nav-class", { id: "my-id", ariaLabel: "My Label" });

    expect(html).toBe('<nav id="my-id" class="nav-class" aria-label="My Label">INNER</nav>');
  });

  it("handles optional id", () => {
    const pagy = new PagyClass();
    const html = pagy.wrapSeriesNav("INNER", "cls");

    expect(html).toMatch(/<nav class="cls"/);
    expect(html).not.toMatch(/id=/);
  });

  it("includes data-pagy if keynav", () => {
    const pagy = new PagyClass({ keynav: true });
    const html = pagy.wrapSeriesNav("INNER", "cls");

    expect(html).toMatch(/data-pagy="k-update_info"/);
  });
});

import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy } from "../../../helpers/stub.js";
import type { ALambda } from "../../../helpers/stub.js";

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

describe("Pagy#input_nav_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    constructor({ page = 1, last = 10 } = {}) {
      super({ page, last });
    }

    override aLambda(): ALambda {
      return (page) => `LINK(${String(page)})`;
    }

    override previousTag(): string {
      return "PREV";
    }

    override nextTag(): string {
      return "NEXT";
    }

    override wrapInputNavJs(html: string, classes: string): string {
      return `WRAP(${classes}|${html})`;
    }

    override bootstrapInputNavJs(): string {
      return "BOOTSTRAP_INPUT_NAV";
    }
  }

  const pagy = () => new PagyClass({ page: 5, last: 50 });

  it("delegates to specific style if provided", () => {
    expect(pagy().inputNavJs("bootstrap")).toBe("BOOTSTRAP_INPUT_NAV");
  });

  it("renders input nav", () => {
    const html = pagy().inputNavJs();

    expect(html).toMatch(/^WRAP\(pagy input-nav-js\|/);

    const content = /WRAP\(.*\|(.*)\)/.exec(html)![1];

    expect(content).toMatch(/^PREV<label>/);
    expect(content).toMatch(/<\/label>NEXT$/);

    const inputRegex = new RegExp(
      `<input name="page" type="number" min="1" max="50" value="5" aria-current="page" style="text-align: center; width: 2rem; padding: 0;">${escapeRegExp(Pagy.A_TAG)}`,
    );
    expect(content).toMatch(inputRegex);

    expect(content).toMatch(/Page <input.*> of 50/);
  });
});

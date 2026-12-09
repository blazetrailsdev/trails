import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import type { Options } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { StubPagy } from "../../../../helpers/stub.js";

describe("Pagy#wrap_series_nav_js", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    constructor(options: Options = {}) {
      super({ options });
      this._update = ["update_info"];
    }

    override series({ slots, compact = null }: Options = {}): (number | string)[] {
      const res: (number | string)[] = Array.from({ length: slots as number }, (_, i) => i + 1);
      if ((slots as number) > 3 && (compact == null || compact === false)) {
        res[res.length - 2] = "gap";
      }
      return res;
    }

    override isCalendar(): boolean {
      return this._options.calendar as boolean;
    }

    override pageLabel(page: unknown): string {
      return `Label-${String(page)}`;
    }

    override navAriaLabelAttribute({
      ariaLabel = null,
    }: { ariaLabel?: string | null } = {}): string {
      return `aria-label="${ariaLabel || "default"}"`;
    }

    override dataPagyAttribute(...args: unknown[]): string {
      return `data-pagy="${JSON.stringify(args)}"`;
    }

    override isKeynav(): boolean {
      return this._options.keynav as boolean;
    }
  }

  describe("#sequels", () => {
    it("raises OptionError if steps does not contain 0", () => {
      const pagy = new PagyClass({ steps: { 100: 5 } });
      expect(() => pagy.sequels()).toThrow(Pagy.OptionError);
    });

    it("calculates widths and series for default steps", () => {
      const pagy = new PagyClass({ slots: 5 });
      const [widths, series, labels] = pagy.sequels();

      expect(widths).toEqual([0]);
      expect(series).toEqual([[1, 2, 3, "gap", 5]]);
      expect(labels).toBeNull();
    });

    it("calculates widths and series for multiple steps", () => {
      const pagy = new PagyClass({ steps: { 0: 3, 100: 5 } });
      const [widths, series, labels] = pagy.sequels();

      expect(widths).toEqual([100, 0]);

      expect(series).toEqual([
        [1, 2, 3, "gap", 5],
        [1, 2, 3],
      ]);
      expect(labels).toBeNull();
    });

    it("uses the SERIES_SLOTS default without :slots and :steps", () => {
      const [, series] = new PagyClass().sequels();

      expect(series[0].length).toBe(Pagy.SERIES_SLOTS);
    });

    it("gives precedence to the helper :slots over the instance :slots", () => {
      const pagy = new PagyClass({ slots: 5 });
      const [, series] = pagy.sequels({ slots: 3 });

      expect(series).toEqual([[1, 2, 3]]);
    });

    it("gives precedence to :steps over :slots", () => {
      const pagy = new PagyClass({ slots: 9 });
      const [widths, series] = pagy.sequels({ slots: 7, steps: { 0: 3 } });

      expect(widths).toEqual([0]);
      expect(series).toEqual([[1, 2, 3]]);
    });

    it("applies the instance or the helper :compact to all the steps", () => {
      const steps = { 0: 4, 100: 5 };
      let [, series] = new PagyClass({ steps, compact: true }).sequels();
      expect(series).toEqual([
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4],
      ]);

      [, series] = new PagyClass({ steps }).sequels({ compact: true });
      expect(series).toEqual([
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4],
      ]);

      [, series] = new PagyClass({ steps, compact: true }).sequels({ compact: false });
      expect(series).toEqual([
        [1, 2, 3, "gap", 5],
        [1, 2, "gap", 4],
      ]);
    });

    it("generates labels if calendar", () => {
      const pagy = new PagyClass({ slots: 4, calendar: true });
      const [, , labels] = pagy.sequels();

      expect(labels).toEqual([["Label-1", "Label-2", "gap", "Label-4"]]);
    });
  });

  describe("#wrap_series_nav_js", () => {
    it("renders nav tag with data attribute", () => {
      const pagy = new PagyClass({ slots: 3 });
      const tokens = { a: "A", b: "B" };

      const html = pagy.wrapSeriesNavJs(tokens, "nav-class", { id: "my-id", ariaLabel: "Label" });

      expect(html).toMatch(/<nav id="my-id" class="nav-class" aria-label="Label"/);

      expect(html).toContain('"["snj",["A","B"],"P ",[[0],[[1,2,3]],null]]"');
    });

    it("includes update info if keynav", () => {
      const pagy = new PagyClass({ slots: 3, keynav: true });
      const html = pagy.wrapSeriesNavJs({}, "cls");

      expect(html).toMatch(/,\["update_info"\]\]/);
    });
  });
});

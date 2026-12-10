import * as fs from "node:fs";

import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import type { Options } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { StubPagy } from "../../../../helpers/stub.js";

const snapshots = JSON.parse(
  fs.readFileSync(new URL("../../../../fixtures/series.json", import.meta.url), "utf8"),
) as Record<string, unknown>;

describe("Pagy#series", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    constructor({
      page = 1,
      last = 1,
      ...options
    }: Options & { page?: number; last?: number } = {}) {
      super({ page, last });
      this.assignOptions(options);
    }
  }

  describe("validations", () => {
    it("raises OptionError for invalid slots", () => {
      const p = new PagyClass();
      expect(() => p.series({ slots: -1 })).toThrow(Pagy.OptionError);
      expect(() => p.series({ slots: "5" })).toThrow(Pagy.OptionError);
    });

    it("returns empty array for slots 0", () => {
      const p = new PagyClass({ last: 10 });
      expect(p.series({ slots: 0 })).toEqual([]);
    });
  });

  describe("calculations", () => {
    function verifySeries(label: string, { last, ...options }: Options & { last: number }): void {
      for (let page = 1; page <= last; page++) {
        const pagy = new PagyClass({ page, last });
        expect(pagy.series(options)).toEqual(snapshots[`${label}_page_${page}`]);
      }
    }

    it("computes series for last <= slots", () => {
      verifySeries("last_le_slots", { last: 5, slots: 7 });
    });

    it("computes series for last > slots (default 7)", () => {
      verifySeries("default_gaps", { last: 20 });
    });

    it("computes series for even slots (4)", () => {
      verifySeries("even_slots", { last: 10, slots: 4 });
    });

    it("computes series with compact: true", () => {
      verifySeries("compact", { last: 20, slots: 5, compact: true });
    });

    it("computes series for slots < SERIES_SLOTS (4) without compact", () => {
      verifySeries("small_slots_implicit_compact", { last: 10, slots: 4 });
    });

    it("handles page missing from series (out of bounds)", () => {
      const pagy = new PagyClass({ page: 20, last: 10 });
      const series = pagy.series({ slots: 5 });

      expect(series.some((item) => typeof item === "string")).toBe(false);
      expect(series).not.toContain(20);
    });
  });
});

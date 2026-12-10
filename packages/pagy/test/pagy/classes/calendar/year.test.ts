import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar::Year Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5");

  const period = () => [local(2021, 10, 21, 13, 18, 23, 0), local(2023, 11, 13, 15, 43, 40, 0)];
  const build = (opts: Options = {}) => new Pagy.Calendar.Year({ period: period(), ...opts });

  describe("variables", () => {
    it("computes variables for page 1 (default)", () => {
      const p = build();
      expect(rbObjIvarGet(p, "@initial")).toEqualRuby(local(2021));
      expect(rbObjIvarGet(p, "@final")).toEqualRuby(local(2024));
      expect(p.from).toEqualRuby(local(2021));
      expect(p.to).toEqualRuby(local(2022));
      expect(p.last).toBe(3);
      expect(p.page).toBe(1);
    });

    it("computes variables for page 2", () => {
      const p = build({ page: 2 });
      expect(p.from).toEqualRuby(local(2022));
      expect(p.to).toEqualRuby(local(2023));
    });

    it("computes variables for last page", () => {
      const p = build({ page: 3 });
      expect(p.from).toEqualRuby(local(2023));
      expect(p.to).toEqualRuby(local(2024));
    });

    it("computes variables for desc order", () => {
      const p = build({ order: "desc", page: 1 });
      expect(p.from).toEqualRuby(local(2023));
      expect(p.to).toEqualRuby(local(2024));
    });
  });

  describe("#page_at", () => {
    it("returns page number for time", () => {
      const p = build();
      expect(p.pageAt(local(2021, 10, 21))).toBe(1);
      expect(p.pageAt(local(2022, 1, 1))).toBe(2);
      expect(p.pageAt(local(2023, 11, 13))).toBe(3);
    });

    it("returns page number for time (desc)", () => {
      const p = build({ order: "desc" });
      expect(p.pageAt(local(2021, 10, 21))).toBe(3);
      expect(p.pageAt(local(2023, 11, 13))).toBe(1);
    });
  });
});

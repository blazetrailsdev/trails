import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar::Day Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5");

  const period = () => [local(2021, 10, 21, 13, 18, 23, 0), local(2023, 11, 13, 15, 43, 40, 0)];
  const build = (opts: Options = {}) => new Pagy.Calendar.Day({ period: period(), ...opts });

  describe("variables", () => {
    it("computes variables for page 1", () => {
      const p = build();
      expect(rbObjIvarGet(p, "@initial")).toEqualRuby(local(2021, 10, 21));
      expect(rbObjIvarGet(p, "@final")).toEqualRuby(local(2023, 11, 14));
      expect(p.from).toEqualRuby(local(2021, 10, 21));
      expect(p.to).toEqualRuby(local(2021, 10, 22));
      expect(p.last).toBe(754);
    });

    it("computes variables for page 2", () => {
      const p = build({ page: 2 });
      expect(p.from).toEqualRuby(local(2021, 10, 22));
      expect(p.to).toEqualRuby(local(2021, 10, 23));
    });

    it("computes variables for desc order", () => {
      const p = build({ order: "desc" });
      expect(p.from).toEqualRuby(local(2023, 11, 13));
      expect(p.to).toEqualRuby(local(2023, 11, 14));
    });
  });

  describe("#page_at", () => {
    it("returns page number", () => {
      const p = build();
      expect(p.pageAt(local(2021, 10, 21))).toBe(1);
      expect(p.pageAt(local(2021, 10, 26))).toBe(6);
      expect(p.pageAt(local(2023, 11, 13))).toBe(754);
    });

    it("returns the page of the same instant in another zone", () => {
      const p = build();
      const time = local(2021, 10, 26, 22);
      expect(p.pageAt(time.inTimeZone("Etc/UTC"))).toBe(6);
      expect(p.pageAt(local(2023, 11, 13, 23, 59, 59.5), { fitTime: true })).toBe(754);
    });
  });
});

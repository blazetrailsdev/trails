import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar::Month Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5");

  const period = () => [local(2021, 10, 21, 13, 18, 23, 0), local(2023, 11, 13, 15, 43, 40, 0)];
  const build = (opts: Options = {}) => new Pagy.Calendar.Month({ period: period(), ...opts });

  describe("variables", () => {
    it("computes variables for page 1", () => {
      const p = build();
      expect(rbObjIvarGet(p, "@initial")).toEqualRuby(local(2021, 10, 1));
      expect(rbObjIvarGet(p, "@final")).toEqualRuby(local(2023, 12, 1));
      expect(p.from).toEqualRuby(local(2021, 10, 1));
      expect(p.to).toEqualRuby(local(2021, 11, 1));
      expect(p.last).toBe(26);
    });

    it("computes variables for page 2", () => {
      const p = build({ page: 2 });
      expect(p.from).toEqualRuby(local(2021, 11, 1));
      expect(p.to).toEqualRuby(local(2021, 12, 1));
    });

    it("computes variables for desc order", () => {
      const p = build({ order: "desc" });
      expect(p.from).toEqualRuby(local(2023, 11, 1));
      expect(p.to).toEqualRuby(local(2023, 12, 1));
    });
  });

  describe("#page_at", () => {
    it("returns page number", () => {
      const p = build();
      expect(p.pageAt(local(2021, 10, 21))).toBe(1);
      expect(p.pageAt(local(2022, 1, 1))).toBe(4);
      expect(p.pageAt(local(2023, 11, 13))).toBe(26);
    });
  });
});

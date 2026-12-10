import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar::Quarter Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5");

  const period = () => [local(2021, 10, 21, 13, 18, 23, 0), local(2023, 11, 13, 15, 43, 40, 0)];
  const build = (opts: Options = {}) => new Pagy.Calendar.Quarter({ period: period(), ...opts });

  describe("variables", () => {
    it("computes variables for page 1", () => {
      const p = build();
      expect(rbObjIvarGet(p, "@initial")).toEqualRuby(local(2021, 10, 1));
      expect(rbObjIvarGet(p, "@final")).toEqualRuby(local(2024, 1, 1));
      expect(p.from).toEqualRuby(local(2021, 10, 1));
      expect(p.to).toEqualRuby(local(2022, 1, 1));
      expect(p.last).toBe(9);
    });

    it("computes variables for page 2", () => {
      const p = build({ page: 2 });
      expect(p.from).toEqualRuby(local(2022, 1, 1));
      expect(p.to).toEqualRuby(local(2022, 4, 1));
    });

    it("computes variables for desc order", () => {
      const p = build({ order: "desc" });
      expect(p.from).toEqualRuby(local(2023, 10, 1));
      expect(p.to).toEqualRuby(local(2024, 1, 1));
    });
  });

  describe("#page_label", () => {
    it("formats with %q token", () => {
      const p = build({ format: "Q%q %Y" });
      expect(p.pageLabel(1)).toBe("Q4 2021");
      expect(p.pageLabel(2)).toBe("Q1 2022");
    });
  });

  describe("#page_at", () => {
    it("returns page number", () => {
      const p = build();
      expect(p.pageAt(local(2021, 10, 21))).toBe(1);
      expect(p.pageAt(local(2022, 1, 1))).toBe(2);
      expect(p.pageAt(local(2023, 11, 13))).toBe(9);
    });
  });
});

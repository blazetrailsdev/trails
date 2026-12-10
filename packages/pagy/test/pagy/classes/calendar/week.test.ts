import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";
import { setBeginningOfWeek } from "@blazetrails/activesupport/core-ext/date/calculations";
import { Date as RubyDate, DateTime } from "@blazetrails/date";
import { afterEach, beforeEach } from "vitest";

describe("Pagy::Calendar::Week Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5");
  beforeEach(() => {
    setBeginningOfWeek(":sunday");
  });
  afterEach(() => {
    setBeginningOfWeek(":monday");
  });

  const period = () => [local(2021, 10, 21, 13, 18, 23, 0), local(2023, 11, 13, 15, 43, 40, 0)];
  const build = (opts: Options = {}) => new Pagy.Calendar.Week({ period: period(), ...opts });

  describe("variables", () => {
    it("computes variables for page 1", () => {
      const p = build();
      expect(rbObjIvarGet(p, "@initial")).toEqualRuby(local(2021, 10, 17));
      expect(rbObjIvarGet(p, "@final")).toEqualRuby(local(2023, 11, 19));
      expect(p.from).toEqualRuby(local(2021, 10, 17));
      expect(p.to).toEqualRuby(local(2021, 10, 24));
      expect(p.last).toBe(109);
    });

    it("computes variables for page 2", () => {
      const p = build({ page: 2 });
      expect(p.from).toEqualRuby(local(2021, 10, 24));
      expect(p.to).toEqualRuby(local(2021, 10, 31));
    });

    it("computes variables for desc order", () => {
      const p = build({ order: "desc" });
      expect(p.from).toEqualRuby(local(2023, 11, 12));
      expect(p.to).toEqualRuby(local(2023, 11, 19));
    });
  });

  describe("#page_at", () => {
    it("returns page number", () => {
      const p = build();
      expect(p.pageAt(local(2021, 10, 21))).toBe(1);
      expect(p.pageAt(local(2021, 10, 26))).toBe(2);
      expect(p.pageAt(local(2023, 11, 13))).toBe(109);
    });

    it("returns the page number for a Date and a DateTime", () => {
      const p = build();
      expect(p.pageAt(new RubyDate(2021, 10, 26))).toBe(2);
      expect(p.pageAt(new DateTime(2021, 10, 26, 12))).toBe(2);
    });
  });
});

import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { Date as RubyDate, DateTime, Time as RubyTime } from "@blazetrails/date";
import { raised } from "../../../helpers/raised.js";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar::Unit Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5", "Etc/UTC");

  const unitClass = Pagy.Calendar.Year;
  const period = () => [local(2021, 10, 21), local(2023, 11, 13)];
  const build = (opts: Options = {}) => new unitClass({ period: period(), ...opts });

  describe("initialization validations", () => {
    it("raises OptionError if period is not an Array", () => {
      expect(() => build({ period: "invalid" })).toThrow(Pagy.OptionError);
    });

    it("raises OptionError if period items are not TimeWithZone", () => {
      expect(() => build({ period: [RubyTime.now(), RubyTime.now().plus(100)] })).toThrow(
        Pagy.OptionError,
      );
    });

    it("raises OptionError if starting time > ending time", () => {
      expect(() => build({ period: [period()[1], period()[0]] })).toThrow(Pagy.OptionError);
    });
  });

  describe("#page_at", () => {
    it("returns page number for time within range", () => {
      expect(build().pageAt(local(2022, 5, 1))).toBe(2);
    });

    it("raises RangeError for time out of range", () => {
      const pagy = build();
      expect(() => pagy.pageAt(local(2020))).toThrow(Pagy.RangeError);
      expect(() => pagy.pageAt(local(2030))).toThrow(Pagy.RangeError);
    });

    it("reports the range that excludes its end in the RangeError message", () => {
      const pagy = build();
      expect(() => pagy.pageAt(local(2024))).toThrow(Pagy.RangeError);
      expect(raised(() => pagy.pageAt(local(2024))).message).toContain(
        "expected :time in 2021-01-01 00:00:00 -0500...2024-01-01 00:00:00 -0500; got",
      );
    });

    it("returns the page in the zone of the period for a Date and a DateTime", () => {
      const pagy = build();
      expect(pagy.pageAt(new RubyDate(2022, 5, 1))).toBe(2);
      expect(pagy.pageAt(new DateTime(2022, 1, 1, 3))).toBe(1);
    });

    it("fits time to start/end with fit_time option", () => {
      const pagy = build();
      expect(pagy.pageAt(local(2020), { fitTime: true })).toBe(1);
      expect(pagy.pageAt(local(2030), { fitTime: true })).toBe(3);
    });

    it("returns the last page for a time in the last second of the range", () => {
      const pagy = build();
      const time = local(2023, 12, 31, 23, 59, 59.5);
      expect(pagy.pageAt(time)).toBe(3);
      expect(pagy.pageAt(time, { fitTime: true })).toBe(3);
    });

    it("returns the page in the zone of the period for a time in another zone", () => {
      const pagy = build();
      expect(pagy.pageAt(RubyTime.utc(2022, 1, 1, 3))).toBe(1);
      expect(
        pagy.pageAt(
          (RubyTime.utc(2022, 1, 1, 3) as unknown as { inTimeZone(z: string): unknown }).inTimeZone(
            "Etc/UTC",
          ),
        ),
      ).toBe(1);
    });
  });

  describe("#assign_empty_page_variables", () => {
    it("sets variables relative to final edge for :asc order", () => {
      const p = build({ page: 10 });
      const final = rbObjIvarGet(p, "@final");

      expect(p.in).toBe(0);
      expect(p.from).toEqualRuby(final);
      expect(p.to).toEqualRuby(final);
      expect(p.previous).toBe(3);
    });

    it("sets variables relative to initial edge for :desc order", () => {
      const p = build({ page: 10, order: "desc" });
      const initial = rbObjIvarGet(p, "@initial");

      expect(p.in).toBe(0);
      expect(p.from).toEqualRuby(initial);
      expect(p.to).toEqualRuby(initial);
      expect(p.previous).toBe(3);
    });
  });

  describe("#localize", () => {
    it("formats time using strftime", () => {
      const p = build();
      const time = local(2022, 1, 1);
      expect(p.localize(time, { format: "%Y-%m" })).toBe("2022-01");
    });
  });

  describe("#active_period", () => {
    it("returns period clipped to period start/end", () => {
      const p = build({ page: 1 });
      const [startPeriod, endPeriod] = p.activePeriod();

      expect(startPeriod).toEqualRuby(period()[0]);
      expect(endPeriod).toEqualRuby(p.to.minus(1));
    });

    it("returns period clipped to page bounds if fully inside", () => {
      const p = build({ page: 2 });
      const [startPeriod, endPeriod] = p.activePeriod();

      expect(startPeriod).toEqualRuby(p.from);
      expect(endPeriod).toEqualRuby(p.to.minus(1));
    });
  });

  describe("#time_offset_for", () => {
    it("calculates offset for asc", () => {
      const p = build({ order: "asc" });
      expect(p.timeOffsetFor(1)).toBe(0);
      expect(p.timeOffsetFor(2)).toBe(1);
    });

    it("calculates offset for desc", () => {
      const p = build({ order: "desc" });
      expect(p.timeOffsetFor(1)).toBe(2);
      expect(p.timeOffsetFor(3)).toBe(0);
    });
  });
});

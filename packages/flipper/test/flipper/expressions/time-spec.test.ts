import { Date, DateTime, Time } from "@blazetrails/date";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Time;
const time = Time.now().round();

describe("Flipper::Expressions::Time", () => {
  describe("#call", () => {
    it("returns time for #to_s format", () => {
      expect(describedClass.call(time.toS())).toEqualRuby(time);
    });

    it("returns time for #iso8601 format", () => {
      expect(describedClass.call(time.iso8601())).toEqualRuby(time);
    });

    it("returns time for epoch integer", () => {
      expect(describedClass.call(time.toI())).toEqualRuby(Time.at(time.toI()).utc());
    });

    it("returns time for epoch float", () => {
      expect(describedClass.call(time.toF())!.toF()).toBeWithinDelta(time.toF(), 0.001);
    });

    it("returns utc for string input", () => {
      expect(describedClass.call(time.toS())!.isUtc()).toBe(true);
    });

    it("returns utc for numeric input", () => {
      expect(describedClass.call(time.toI())!.isUtc()).toBe(true);
    });

    it("returns utc time for Time input", () => {
      const result = describedClass.call(time.getlocal("+09:00"))!;
      expect(result).toEqualRuby(time);
      expect(result.isUtc()).toBe(true);
    });

    it("leaves the Time it was given in its own zone", () => {
      const value = time.getlocal("+09:00");
      describedClass.call(value);
      expect(value.utcOffset).toEqual(9 * 3600);
    });

    it("returns time for DateTime input", () => {
      expect(describedClass.call(time.toDatetime())).toEqualRuby(time);
    });

    it("returns time for DateTime input with an offset", () => {
      const datetime = new DateTime(2026, 11, 1, 9, 30, 0, "-05:00");
      expect(describedClass.call(datetime)).toEqualRuby(Time.utc(2026, 11, 1, 14, 30));
    });

    it("keeps fractional seconds and second-level offsets for DateTime input", () => {
      const datetime = new DateTime(
        2026,
        11,
        1,
        14,
        30,
        new Rational(1, 2),
        new Rational(5 * 3600 + 30 * 60 + 45, 86_400),
      );
      expect(describedClass.call(datetime)).toEqualRuby(
        Time.utc(2026, 11, 1, 8, 59, new Rational(31, 2)),
      );
    });

    it("returns midnight UTC for Date input outside a UTC server time zone", () => {
      const original = env["TZ"];
      try {
        setEnv("TZ", "America/New_York");
        const result = describedClass.call(new Date(2026, 11, 1))!;
        expect(result).toEqualRuby(Time.utc(2026, 11, 1));
        expect(result.isUtc()).toBe(true);
      } finally {
        setEnv("TZ", original);
      }
    });

    it("returns nil for values that aren't times", () => {
      for (const value of [null, true, {}, [], "", "not a time", "2026-13-45", Infinity, NaN]) {
        expect(describedClass.call(value)).toBeNull();
      }
    });
  });
});

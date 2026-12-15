import { describe, it, expect } from "vitest";
import { setZone, zone, type TimeWithZone } from "@blazetrails/activesupport";
import { TimeZoneConverter } from "../../../lib/attribute-methods/time-zone-conversion.js";
import { DateTime } from "../../../lib/type/date-time.js";
import { Time } from "../../../lib/type/time.js";
import { Base } from "../../../lib/index.js";
import { defaultTimezone, setDefaultTimezone } from "../../../lib/active-record.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("TimeZoneConverterTest", () => {
  fixtures([]);

  it("comparison with date time type", () => {
    const value = new TimeZoneConverter(new DateTime());
    const valueFromCache = new TimeZoneConverter(new DateTime());

    expect(value.equals(valueFromCache)).toBe(true);
    expect(value.equals("foo" as any)).not.toBe(true);
  });

  it("time attributes with fixed date normalization", () => {
    const oldTimeZone = zone();
    try {
      setZone("Tokyo");

      const subtype = new Time();
      const converter = new TimeZoneConverter(subtype);

      const timeValue = converter.cast("14:30") as TimeWithZone;

      expect(timeValue.year).toBe(2000);
      expect(timeValue.month).toBe(1);
      expect(timeValue.day).toBe(1);
      expect(timeValue.hour).toBe(14);
      expect(timeValue.min).toBe(30);

      const timeValue2 = converter.cast("14:30") as TimeWithZone;

      expect(timeValue2.year).toBe(timeValue.year);
      expect(timeValue2.month).toBe(timeValue.month);
      expect(timeValue2.day).toBe(timeValue.day);
    } finally {
      setZone(oldTimeZone);
    }
  });

  it("time attribute dirty tracking with fixed date", async () => {
    const oldTimeZone = zone();
    const oldDefaultTimezone = defaultTimezone();
    try {
      setZone("Tokyo");
      setDefaultTimezone("utc");

      const timezoneAwareTopic = class extends Base {
        declare bonus_time: TimeWithZone | string | null;

        static {
          this.tableName = "topics";
          this.timeZoneAwareAttributes = true;
          this.timeZoneAwareTypes = ["datetime", "time"];
          this.attribute("bonus_time", "time");
        }
      };

      const topic = await timezoneAwareTopic.createBang({ bonus_time: "08:00" });
      await topic.reload();
      topic.bonus_time = "08:00";
      expect(topic.attributeChanged("bonus_time")).toBeFalsy();
    } finally {
      setZone(oldTimeZone);
      setDefaultTimezone(oldDefaultTimezone);
    }
  });
});

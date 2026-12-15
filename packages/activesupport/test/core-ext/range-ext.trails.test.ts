import { describe, expect, it } from "vitest";
import { Range } from "@blazetrails/ruby-compat/range";
import { Time as RubyTime } from "@blazetrails/date";
import { hours } from "../../lib/duration.js";
import { TimeWithZone } from "../../lib/time-with-zone.js";
import { TimeZone } from "../../lib/values/time-zone.js";

describe("Range over a begin with no succ", () => {
  it("each and step raise before yielding, whichever way the range runs", () => {
    const twz = new TimeWithZone(
      RubyTime.utc(2006, 11, 28, 10, 30),
      TimeZone.find("Eastern Time (US & Canada)")!,
    );
    const earlier = twz.minus(hours(1)) as TimeWithZone;
    for (const range of [new Range(earlier, twz), new Range(twz, earlier)]) {
      const yielded: unknown[] = [];
      expect(() => range.each((v) => yielded.push(v))).toThrow(TypeError);
      expect(() => range.step(2, (v) => yielded.push(v))).toThrow(TypeError);
      expect(yielded).toEqual([]);
    }
  });
});

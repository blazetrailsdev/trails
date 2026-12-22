import { describe, expect, it } from "vitest";
import { Timezone, TimezoneOffset } from "../lib/index.js";
import {
  assertEqualWithOffset,
  timeTypesHelpers,
  type TimeTypesTimeHelper,
} from "./support/test-utils.js";

describe("TCTimezoneUTC", () => {
  it("2004", () => {
    const tz = Timezone.get("UTC");

    timeTypesHelpers("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      const [t1, t2] = [h.time(2004, 1, 1, 0, 0, 0, 0, 0), h.time(2004, 12, 31, 23, 59, 59, 0, 0)];
      const [u1, u2] = [h.time(2004, 1, 1, 0, 0, 0), h.time(2004, 12, 31, 23, 59, 59)];

      assertEqualWithOffset(h.outputTime(2004, 1, 1, 0, 0, 0, 0, 0), tz.toLocal(t1));
      assertEqualWithOffset(h.outputTime(2004, 12, 31, 23, 59, 59, 0, 0), tz.toLocal(t2));

      assertEqualWithOffset(h.outputTime(2004, 1, 1, 0, 0, 0, 0, 0), tz.utcToLocal(u1));
      assertEqualWithOffset(h.outputTime(2004, 12, 31, 23, 59, 59, 0, 0), tz.utcToLocal(u2));

      assertEqualWithOffset(h.outputTime(2004, 1, 1, 0, 0, 0, 0, "utc"), tz.localToUtc(u1));
      assertEqualWithOffset(h.outputTime(2004, 12, 31, 23, 59, 59, 0, "utc"), tz.localToUtc(u2));

      expect(tz.periodFor(t1).zoneIdentifier).toBe("UTC");
      expect(tz.periodFor(t2).zoneIdentifier).toBe("UTC");

      expect(tz.periodForUtc(u1).zoneIdentifier).toBe("UTC");
      expect(tz.periodForUtc(u2).zoneIdentifier).toBe("UTC");

      expect(tz.periodForLocal(u1).zoneIdentifier).toBe("UTC");
      expect(tz.periodForLocal(u2).zoneIdentifier).toBe("UTC");

      expect(tz.periodFor(t1).observedUtcOffset).toBe(0);
      expect(tz.periodFor(t2).observedUtcOffset).toBe(0);

      expect(tz.periodForUtc(u1).observedUtcOffset).toBe(0);
      expect(tz.periodForUtc(u2).observedUtcOffset).toBe(0);

      expect(tz.periodForLocal(u1).observedUtcOffset).toBe(0);
      expect(tz.periodForLocal(u2).observedUtcOffset).toBe(0);

      const transitions = tz.transitionsUpTo(h.time(2005, 1, 1, 0, 0, 0, 0, 0), t1);
      expect(transitions.length).toBe(0);

      const offsets = tz.offsetsUpTo(h.time(2005, 1, 1, 0, 0, 0, 0, 0), t1);
      expect(offsets).toEqual([new TimezoneOffset(0, 0, "UTC")]);
    });
  });
});

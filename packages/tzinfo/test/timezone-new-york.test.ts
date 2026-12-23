import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import {
  AmbiguousTime,
  DataSource,
  PeriodNotFound,
  Timestamp,
  Timezone,
  TimezoneOffset,
  TZInfo,
} from "../lib/index.js";
import {
  assertArraySameItems,
  assertEqualWithOffset,
  assertRaises,
  timeTypesTest,
  type TimeTypesTimeHelper,
} from "./support/test-utils.js";
import { loadPath } from "./tzinfo-data2/load-path.js";

// prettier-ignore
describe("TCTimezoneNewYork", () => {
  let origDataSource: DataSource;

  beforeAll(async () => {
    Object.assign(TZInfo.loadPath, loadPath);
    await TZInfo.DataSources.RubyDataSource.load();
    origDataSource = DataSource.get();
    DataSource.set(new TZInfo.DataSources.RubyDataSource());
  });

  afterAll(() => {
    DataSource.set(origDataSource);
  });

  it("2004", () => {
    const tz = Timezone.get("America/New_York");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(2004, 4, 4,1,59,59,0,-18000), tz.utcToLocal(h.time(2004, 4, 4,6,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004, 4, 4,3, 0, 0,0,-14400), tz.utcToLocal(h.time(2004, 4, 4,7, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,-14400), tz.utcToLocal(h.time(2004,10,31,5,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1, 0, 0,0,-18000), tz.utcToLocal(h.time(2004,10,31,6, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(2004, 4, 4,1,59,59,0,-18000), tz.utcToLocal(h.time(2004, 4, 4,6,59,59)));
      assertEqualWithOffset(h.outputTime(2004, 4, 4,3, 0, 0,0,-14400), tz.utcToLocal(h.time(2004, 4, 4,7, 0, 0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,-14400), tz.utcToLocal(h.time(2004,10,31,5,59,59)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1, 0, 0,0,-18000), tz.utcToLocal(h.time(2004,10,31,6, 0, 0)));

      assertEqualWithOffset(h.outputTime(2004, 4, 4,6,59,59,0,"utc"), tz.localToUtc(h.time(2004, 4, 4,1,59,59)));
      assertEqualWithOffset(h.outputTime(2004, 4, 4,7, 0, 0,0,"utc"), tz.localToUtc(h.time(2004, 4, 4,3, 0, 0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,5,59,59,0,"utc"), tz.localToUtc(h.time(2004,10,31,1,59,59),  true));
      assertEqualWithOffset(h.outputTime(2004,10,31,6,59,59,0,"utc"), tz.localToUtc(h.time(2004,10,31,1,59,59), false));
      assertEqualWithOffset(h.outputTime(2004,10,31,5, 0, 0,0,"utc"), tz.localToUtc(h.time(2004,10,31,1, 0, 0),  true));
      assertEqualWithOffset(h.outputTime(2004,10,31,6, 0, 0,0,"utc"), tz.localToUtc(h.time(2004,10,31,1, 0, 0), false));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(2004, 4, 4,2,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(2004,10,31,1,0,0)));

      expect(tz.periodFor(h.time(2004, 4, 4,6,59,59,0,0)).zoneIdentifier).toBe("EST");
      expect(tz.periodFor(h.time(2004, 4, 4,7, 0, 0,0,0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodFor(h.time(2004,10,31,5,59,59,0,0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodFor(h.time(2004,10,31,6, 0, 0,0,0)).zoneIdentifier).toBe("EST");

      expect(tz.periodForUtc(h.time(2004, 4, 4,6,59,59)).zoneIdentifier).toBe("EST");
      expect(tz.periodForUtc(h.time(2004, 4, 4,7, 0, 0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForUtc(h.time(2004,10,31,5,59,59)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForUtc(h.time(2004,10,31,6, 0, 0)).zoneIdentifier).toBe("EST");

      expect(tz.periodForLocal(h.time(2004, 4, 4,1,59,59)).zoneIdentifier).toBe("EST");
      expect(tz.periodForLocal(h.time(2004, 4, 4,3, 0, 0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59),  true).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59), false).zoneIdentifier).toBe("EST");
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0),  true).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0), false).zoneIdentifier).toBe("EST");

      expect(tz.periodFor(h.time(2004, 4, 4,6,59,59,0,0)).observedUtcOffset).toBe(-18000);
      expect(tz.periodFor(h.time(2004, 4, 4,7, 0, 0,0,0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodFor(h.time(2004,10,31,5,59,59,0,0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodFor(h.time(2004,10,31,6, 0, 0,0,0)).observedUtcOffset).toBe(-18000);

      expect(tz.periodForUtc(h.time(2004, 4, 4,6,59,59)).observedUtcOffset).toBe(-18000);
      expect(tz.periodForUtc(h.time(2004, 4, 4,7, 0, 0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForUtc(h.time(2004,10,31,5,59,59)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForUtc(h.time(2004,10,31,6, 0, 0)).observedUtcOffset).toBe(-18000);

      expect(tz.periodForLocal(h.time(2004, 4, 4,1,59,59)).observedUtcOffset).toBe(-18000);
      expect(tz.periodForLocal(h.time(2004, 4, 4,3, 0, 0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59),  true).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59), false).observedUtcOffset).toBe(-18000);
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0),  true).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0), false).observedUtcOffset).toBe(-18000);

      const transitions = tz.transitionsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,4,4,7,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(-18000,    0, "EST"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(-18000, 3600, "EDT"));
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,10,31,6,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(-18000, 3600, "EDT"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(-18000,    0, "EST"));

      const offsets = tz.offsetsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(-18000, 0, "EST"), new TimezoneOffset(-18000, 3600, "EDT")], offsets);
    });
  });

  it("1957", () => {
    const tz = Timezone.get("America/New_York");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1957, 4,28,1,59,59,0,-18000), tz.utcToLocal(h.time(1957, 4,28,6,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1957, 4,28,3, 0, 0,0,-14400), tz.utcToLocal(h.time(1957, 4,28,7, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(1957,10,27,1,59,59,0,-14400), tz.utcToLocal(h.time(1957,10,27,5,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1957,10,27,1, 0, 0,0,-18000), tz.utcToLocal(h.time(1957,10,27,6, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(1957, 4,28,1,59,59,0,-18000), tz.utcToLocal(h.time(1957, 4,28,6,59,59)));
      assertEqualWithOffset(h.outputTime(1957, 4,28,3, 0, 0,0,-14400), tz.utcToLocal(h.time(1957, 4,28,7, 0, 0)));
      assertEqualWithOffset(h.outputTime(1957,10,27,1,59,59,0,-14400), tz.utcToLocal(h.time(1957,10,27,5,59,59)));
      assertEqualWithOffset(h.outputTime(1957,10,27,1, 0, 0,0,-18000), tz.utcToLocal(h.time(1957,10,27,6, 0, 0)));

      assertEqualWithOffset(h.outputTime(1957, 4,28,6,59,59,0,"utc"), tz.localToUtc(h.time(1957, 4,28,1,59,59)));
      assertEqualWithOffset(h.outputTime(1957, 4,28,7, 0, 0,0,"utc"), tz.localToUtc(h.time(1957, 4,28,3, 0, 0)));
      assertEqualWithOffset(h.outputTime(1957,10,27,5,59,59,0,"utc"), tz.localToUtc(h.time(1957,10,27,1,59,59),  true));
      assertEqualWithOffset(h.outputTime(1957,10,27,6,59,59,0,"utc"), tz.localToUtc(h.time(1957,10,27,1,59,59), false));
      assertEqualWithOffset(h.outputTime(1957,10,27,5, 0, 0,0,"utc"), tz.localToUtc(h.time(1957,10,27,1, 0, 0),  true));
      assertEqualWithOffset(h.outputTime(1957,10,27,6, 0, 0,0,"utc"), tz.localToUtc(h.time(1957,10,27,1, 0, 0), false));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(1957, 4,28,2,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(1957,10,27,1,0,0)));

      expect(tz.periodFor(h.time(1957, 4,28,6,59,59,0,0)).zoneIdentifier).toBe("EST");
      expect(tz.periodFor(h.time(1957, 4,28,7, 0, 0,0,0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodFor(h.time(1957,10,27,5,59,59,0,0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodFor(h.time(1957,10,27,6, 0, 0,0,0)).zoneIdentifier).toBe("EST");

      expect(tz.periodForUtc(h.time(1957, 4,28,6,59,59)).zoneIdentifier).toBe("EST");
      expect(tz.periodForUtc(h.time(1957, 4,28,7, 0, 0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForUtc(h.time(1957,10,27,5,59,59)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForUtc(h.time(1957,10,27,6, 0, 0)).zoneIdentifier).toBe("EST");

      expect(tz.periodForLocal(h.time(1957, 4,28,1,59,59)).zoneIdentifier).toBe("EST");
      expect(tz.periodForLocal(h.time(1957, 4,28,3, 0, 0)).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(1957,10,27,1,59,59),  true).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(1957,10,27,1,59,59), false).zoneIdentifier).toBe("EST");
      expect(tz.periodForLocal(h.time(1957,10,27,1, 0, 0),  true).zoneIdentifier).toBe("EDT");
      expect(tz.periodForLocal(h.time(1957,10,27,1, 0, 0), false).zoneIdentifier).toBe("EST");

      expect(tz.periodFor(h.time(1957, 4,28,6,59,59,0,0)).observedUtcOffset).toBe(-18000);
      expect(tz.periodFor(h.time(1957, 4,28,7, 0, 0,0,0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodFor(h.time(1957,10,27,5,59,59,0,0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodFor(h.time(1957,10,27,6, 0, 0,0,0)).observedUtcOffset).toBe(-18000);

      expect(tz.periodForUtc(h.time(1957, 4,28,6,59,59)).observedUtcOffset).toBe(-18000);
      expect(tz.periodForUtc(h.time(1957, 4,28,7, 0, 0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForUtc(h.time(1957,10,27,5,59,59)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForUtc(h.time(1957,10,27,6, 0, 0)).observedUtcOffset).toBe(-18000);

      expect(tz.periodForLocal(h.time(1957, 4,28,1,59,59)).observedUtcOffset).toBe(-18000);
      expect(tz.periodForLocal(h.time(1957, 4,28,3, 0, 0)).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(1957,10,27,1,59,59),  true).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(1957,10,27,1,59,59), false).observedUtcOffset).toBe(-18000);
      expect(tz.periodForLocal(h.time(1957,10,27,1, 0, 0),  true).observedUtcOffset).toBe(-14400);
      expect(tz.periodForLocal(h.time(1957,10,27,1, 0, 0), false).observedUtcOffset).toBe(-18000);

      const transitions = tz.transitionsUpTo(h.time(1958,1,1,0,0,0,0,0), h.time(1957,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(1957,4,28,7,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(-18000,    0, "EST"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(-18000, 3600, "EDT"));
      assertEqualWithOffset(Timestamp.for(Time.utc(1957,10,27,6,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(-18000, 3600, "EDT"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(-18000,    0, "EST"));

      const offsets = tz.offsetsUpTo(h.time(1958,1,1,0,0,0,0,0), h.time(1957,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(-18000, 0, "EST"), new TimezoneOffset(-18000, 3600, "EDT")], offsets);
    });
  });

  it("time boundary", () => {
    const tz = Timezone.get("America/New_York");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1970,1,1,0,0,0,0,-18000),     tz.toLocal(h.time(1970,1,1,5,0,0,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1,0,0,0,0,-18000), tz.utcToLocal(h.time(1970,1,1,5,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1,5,0,0,0,  "utc"), tz.localToUtc(h.time(1970,1,1,0,0,0)));
    });
  });
});

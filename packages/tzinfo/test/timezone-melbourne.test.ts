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
describe("TCTimezoneMelbourne", () => {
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
    const tz = Timezone.get("Australia/Melbourne");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(2004, 3,28,2,59,59,0,39600), tz.toLocal(h.time(2004, 3,27,15,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004, 3,28,2, 0, 0,0,36000), tz.toLocal(h.time(2004, 3,27,16, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,36000), tz.toLocal(h.time(2004,10,30,15,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,3, 0, 0,0,39600), tz.toLocal(h.time(2004,10,30,16, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(2004, 3,28,2,59,59,0,39600), tz.utcToLocal(h.time(2004, 3,27,15,59,59)));
      assertEqualWithOffset(h.outputTime(2004, 3,28,2, 0, 0,0,36000), tz.utcToLocal(h.time(2004, 3,27,16, 0, 0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,36000), tz.utcToLocal(h.time(2004,10,30,15,59,59)));
      assertEqualWithOffset(h.outputTime(2004,10,31,3, 0, 0,0,39600), tz.utcToLocal(h.time(2004,10,30,16, 0, 0)));

      assertEqualWithOffset(h.outputTime(2004, 3,27,15,59,59,0,"utc"), tz.localToUtc(h.time(2004, 3,28,2,59,59),  true));
      assertEqualWithOffset(h.outputTime(2004, 3,27,16,59,59,0,"utc"), tz.localToUtc(h.time(2004, 3,28,2,59,59), false));
      assertEqualWithOffset(h.outputTime(2004, 3,27,15, 0, 0,0,"utc"), tz.localToUtc(h.time(2004, 3,28,2, 0, 0),  true));
      assertEqualWithOffset(h.outputTime(2004, 3,27,16, 0, 0,0,"utc"), tz.localToUtc(h.time(2004, 3,28,2, 0, 0), false));
      assertEqualWithOffset(h.outputTime(2004,10,30,15,59,59,0,"utc"), tz.localToUtc(h.time(2004,10,31,1,59,59)));
      assertEqualWithOffset(h.outputTime(2004,10,30,16, 0, 0,0,"utc"), tz.localToUtc(h.time(2004,10,31,3, 0, 0)));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(2004,10,31,2,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(2004, 3,28,2,0,0)));

      expect(tz.periodFor(h.time(2004, 3,27,15,59,59,0,0)).zoneIdentifier).toBe("AEDT");
      expect(tz.periodFor(h.time(2004, 3,27,16, 0, 0,0,0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodFor(h.time(2004,10,30,15,59,59,0,0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodFor(h.time(2004,10,30,16, 0, 0,0,0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodForUtc(h.time(2004, 3,27,15,59,59)).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForUtc(h.time(2004, 3,27,16, 0, 0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForUtc(h.time(2004,10,30,15,59,59)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForUtc(h.time(2004,10,30,16, 0, 0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodForLocal(h.time(2004, 3,28,2,59,59),  true).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForLocal(h.time(2004, 3,28,2,59,59), false).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0),  true).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0), false).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(2004,10,31,3, 0, 0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodFor(h.time(2004, 3,27,15,59,59,0,0)).observedUtcOffset).toBe(39600);
      expect(tz.periodFor(h.time(2004, 3,27,16, 0, 0,0,0)).observedUtcOffset).toBe(36000);
      expect(tz.periodFor(h.time(2004,10,30,15,59,59,0,0)).observedUtcOffset).toBe(36000);
      expect(tz.periodFor(h.time(2004,10,30,16, 0, 0,0,0)).observedUtcOffset).toBe(39600);

      expect(tz.periodForUtc(h.time(2004, 3,27,15,59,59)).observedUtcOffset).toBe(39600);
      expect(tz.periodForUtc(h.time(2004, 3,27,16, 0, 0)).observedUtcOffset).toBe(36000);
      expect(tz.periodForUtc(h.time(2004,10,30,15,59,59)).observedUtcOffset).toBe(36000);
      expect(tz.periodForUtc(h.time(2004,10,30,16, 0, 0)).observedUtcOffset).toBe(39600);

      expect(tz.periodForLocal(h.time(2004, 3,28,2,59,59),  true).observedUtcOffset).toBe(39600);
      expect(tz.periodForLocal(h.time(2004, 3,28,2,59,59), false).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0),  true).observedUtcOffset).toBe(39600);
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0), false).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59)).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(2004,10,31,3, 0, 0)).observedUtcOffset).toBe(39600);

      const transitions = tz.transitionsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,3,27,16,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(36000, 3600, "AEDT"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(36000,    0, "AEST"));
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,10,30,16,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(36000,    0, "AEST"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(36000, 3600, "AEDT"));

      const offsets = tz.offsetsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(36000, 0, "AEST"), new TimezoneOffset(36000, 3600, "AEDT")], offsets);
    });
  });

  it("1942", () => {
    const tz = Timezone.get("Australia/Melbourne");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1942,3,29,1,59,59,0,39600), tz.toLocal(h.time(1942,3,28,14,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1942,3,29,1, 0, 0,0,36000), tz.toLocal(h.time(1942,3,28,15, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(1942,9,27,1,59,59,0,36000), tz.toLocal(h.time(1942,9,26,15,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1942,9,27,3, 0, 0,0,39600), tz.toLocal(h.time(1942,9,26,16, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(1942,3,29,1,59,59,0,39600), tz.utcToLocal(h.time(1942,3,28,14,59,59)));
      assertEqualWithOffset(h.outputTime(1942,3,29,1, 0, 0,0,36000), tz.utcToLocal(h.time(1942,3,28,15, 0, 0)));
      assertEqualWithOffset(h.outputTime(1942,9,27,1,59,59,0,36000), tz.utcToLocal(h.time(1942,9,26,15,59,59)));
      assertEqualWithOffset(h.outputTime(1942,9,27,3, 0, 0,0,39600), tz.utcToLocal(h.time(1942,9,26,16, 0, 0)));

      assertEqualWithOffset(h.outputTime(1942,3,28,14,59,59,0,"utc"), tz.localToUtc(h.time(1942,3,29,1,59,59),  true));
      assertEqualWithOffset(h.outputTime(1942,3,28,15,59,59,0,"utc"), tz.localToUtc(h.time(1942,3,29,1,59,59), false));
      assertEqualWithOffset(h.outputTime(1942,3,28,14, 0, 0,0,"utc"), tz.localToUtc(h.time(1942,3,29,1, 0, 0),  true));
      assertEqualWithOffset(h.outputTime(1942,3,28,15, 0, 0,0,"utc"), tz.localToUtc(h.time(1942,3,29,1, 0, 0), false));
      assertEqualWithOffset(h.outputTime(1942,9,26,15,59,59,0,"utc"), tz.localToUtc(h.time(1942,9,27,1,59,59)));
      assertEqualWithOffset(h.outputTime(1942,9,26,16, 0, 0,0,"utc"), tz.localToUtc(h.time(1942,9,27,3, 0, 0)));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(1942,9,27,2,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(1942,3,29,1,0,0)));

      expect(tz.periodFor(h.time(1942,3,28,14,59,59,0,0)).zoneIdentifier).toBe("AEDT");
      expect(tz.periodFor(h.time(1942,3,28,15, 0, 0,0,0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodFor(h.time(1942,9,26,15,59,59,0,0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodFor(h.time(1942,9,26,16, 0, 0,0,0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodForUtc(h.time(1942,3,28,14,59,59)).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForUtc(h.time(1942,3,28,15, 0, 0)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForUtc(h.time(1942,9,26,15,59,59)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForUtc(h.time(1942,9,26,16, 0, 0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodForLocal(h.time(1942,3,29,1,59,59),  true).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForLocal(h.time(1942,3,29,1,59,59), false).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(1942,3,29,1, 0, 0),  true).zoneIdentifier).toBe("AEDT");
      expect(tz.periodForLocal(h.time(1942,3,29,1, 0, 0), false).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(1942,9,27,1,59,59)).zoneIdentifier).toBe("AEST");
      expect(tz.periodForLocal(h.time(1942,9,27,3, 0, 0)).zoneIdentifier).toBe("AEDT");

      expect(tz.periodFor(h.time(1942,3,28,14,59,59,0,0)).observedUtcOffset).toBe(39600);
      expect(tz.periodFor(h.time(1942,3,28,15, 0, 0,0,0)).observedUtcOffset).toBe(36000);
      expect(tz.periodFor(h.time(1942,9,26,15,59,59,0,0)).observedUtcOffset).toBe(36000);
      expect(tz.periodFor(h.time(1942,9,26,16, 0, 0,0,0)).observedUtcOffset).toBe(39600);

      expect(tz.periodForUtc(h.time(1942,3,28,14,59,59)).observedUtcOffset).toBe(39600);
      expect(tz.periodForUtc(h.time(1942,3,28,15, 0, 0)).observedUtcOffset).toBe(36000);
      expect(tz.periodForUtc(h.time(1942,9,26,15,59,59)).observedUtcOffset).toBe(36000);
      expect(tz.periodForUtc(h.time(1942,9,26,16, 0, 0)).observedUtcOffset).toBe(39600);

      expect(tz.periodForLocal(h.time(1942,3,29,1,59,59),  true).observedUtcOffset).toBe(39600);
      expect(tz.periodForLocal(h.time(1942,3,29,1,59,59), false).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(1942,3,29,1, 0, 0),  true).observedUtcOffset).toBe(39600);
      expect(tz.periodForLocal(h.time(1942,3,29,1, 0, 0), false).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(1942,9,27,1,59,59)).observedUtcOffset).toBe(36000);
      expect(tz.periodForLocal(h.time(1942,9,27,3, 0, 0)).observedUtcOffset).toBe(39600);

      const transitions = tz.transitionsUpTo(h.time(1943,1,1,0,0,0,0,0), h.time(1942,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(1942,3,28,15,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(36000, 3600, "AEDT"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(36000,    0, "AEST"));
      assertEqualWithOffset(Timestamp.for(Time.utc(1942,9,26,16,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(36000,    0, "AEST"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(36000, 3600, "AEDT"));

      const offsets = tz.offsetsUpTo(h.time(1943,1,1,0,0,0,0,0), h.time(1942,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(36000, 0, "AEST"), new TimezoneOffset(36000, 3600, "AEDT")], offsets);
    });
  });

  it("time boundary", () => {
    const tz = Timezone.get("Australia/Melbourne");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1970,1,1,10,0,0,0,36000),     tz.toLocal(h.time(1970,1,1, 0,0,0,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1,10,0,0,0,36000), tz.utcToLocal(h.time(1970,1,1, 0,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1, 0,0,0,0, "utc"), tz.localToUtc(h.time(1970,1,1,10,0,0)));
    });
  });
});

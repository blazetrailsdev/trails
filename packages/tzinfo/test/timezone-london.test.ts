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
describe("TCTimezoneLondon", () => {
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
    const tz = Timezone.get("Europe/London");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(2004, 3,28,0,59,59,0,   0), tz.toLocal(h.time(2004, 3,28,0,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004, 3,28,2, 0, 0,0,3600), tz.toLocal(h.time(2004, 3,28,1, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,3600), tz.toLocal(h.time(2004,10,31,0,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1, 0, 0,0,   0), tz.toLocal(h.time(2004,10,31,1, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(2004, 3,28,0,59,59,0,   0), tz.utcToLocal(h.time(2004, 3,28,0,59,59)));
      assertEqualWithOffset(h.outputTime(2004, 3,28,2, 0, 0,0,3600), tz.utcToLocal(h.time(2004, 3,28,1, 0, 0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,3600), tz.utcToLocal(h.time(2004,10,31,0,59,59)));
      assertEqualWithOffset(h.outputTime(2004,10,31,1, 0, 0,0,   0), tz.utcToLocal(h.time(2004,10,31,1, 0, 0)));

      assertEqualWithOffset(h.outputTime(2004, 3,28,0,59,59,0,"utc"), tz.localToUtc(h.time(2004, 3,28,0,59,59)));
      assertEqualWithOffset(h.outputTime(2004, 3,28,1, 0, 0,0,"utc"), tz.localToUtc(h.time(2004, 3,28,2, 0, 0)));
      assertEqualWithOffset(h.outputTime(2004,10,31,0,59,59,0,"utc"), tz.localToUtc(h.time(2004,10,31,1,59,59),  true));
      assertEqualWithOffset(h.outputTime(2004,10,31,1,59,59,0,"utc"), tz.localToUtc(h.time(2004,10,31,1,59,59), false));
      assertEqualWithOffset(h.outputTime(2004,10,31,0, 0, 0,0,"utc"), tz.localToUtc(h.time(2004,10,31,1, 0, 0),  true));
      assertEqualWithOffset(h.outputTime(2004,10,31,1, 0, 0,0,"utc"), tz.localToUtc(h.time(2004,10,31,1, 0, 0), false));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(2004, 3,28,1,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(2004,10,31,1,0,0)));

      expect(tz.periodFor(h.time(2004, 3,28,0,59,59,0,0)).zoneIdentifier).toBe("GMT");
      expect(tz.periodFor(h.time(2004, 3,28,1, 0, 0,0,0)).zoneIdentifier).toBe("BST");
      expect(tz.periodFor(h.time(2004,10,31,0,59,59,0,0)).zoneIdentifier).toBe("BST");
      expect(tz.periodFor(h.time(2004,10,31,1, 0, 0,0,0)).zoneIdentifier).toBe("GMT");

      expect(tz.periodForUtc(h.time(2004, 3,28,0,59,59)).zoneIdentifier).toBe("GMT");
      expect(tz.periodForUtc(h.time(2004, 3,28,1, 0, 0)).zoneIdentifier).toBe("BST");
      expect(tz.periodForUtc(h.time(2004,10,31,0,59,59)).zoneIdentifier).toBe("BST");
      expect(tz.periodForUtc(h.time(2004,10,31,1, 0, 0)).zoneIdentifier).toBe("GMT");

      expect(tz.periodForLocal(h.time(2004, 3,28,0,59,59)).zoneIdentifier).toBe("GMT");
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0)).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59),  true).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59), false).zoneIdentifier).toBe("GMT");
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0),  true).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0), false).zoneIdentifier).toBe("GMT");

      expect(tz.periodFor(h.time(2004, 3,28,0,59,59,0,0)).observedUtcOffset).toBe(0);
      expect(tz.periodFor(h.time(2004, 3,28,1, 0, 0,0,0)).observedUtcOffset).toBe(3600);
      expect(tz.periodFor(h.time(2004,10,31,0,59,59,0,0)).observedUtcOffset).toBe(3600);
      expect(tz.periodFor(h.time(2004,10,31,1, 0, 0,0,0)).observedUtcOffset).toBe(0);

      expect(tz.periodForUtc(h.time(2004, 3,28,0,59,59)).observedUtcOffset).toBe(0);
      expect(tz.periodForUtc(h.time(2004, 3,28,1, 0, 0)).observedUtcOffset).toBe(3600);
      expect(tz.periodForUtc(h.time(2004,10,31,0,59,59)).observedUtcOffset).toBe(3600);
      expect(tz.periodForUtc(h.time(2004,10,31,1, 0, 0)).observedUtcOffset).toBe(0);

      expect(tz.periodForLocal(h.time(2004, 3,28,0,59,59)).observedUtcOffset).toBe(0);
      expect(tz.periodForLocal(h.time(2004, 3,28,2, 0, 0)).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59),  true).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(2004,10,31,1,59,59), false).observedUtcOffset).toBe(0);
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0),  true).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(2004,10,31,1, 0, 0), false).observedUtcOffset).toBe(0);

      const transitions = tz.transitionsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,3,28,1,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(0,    0, "GMT"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(0, 3600, "BST"));
      assertEqualWithOffset(Timestamp.for(Time.utc(2004,10,31,1,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(0, 3600, "BST"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(0,    0, "GMT"));

      const offsets = tz.offsetsUpTo(h.time(2005,1,1,0,0,0,0,0), h.time(2004,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(0, 0, "GMT"), new TimezoneOffset(0, 3600, "BST")], offsets);
    });
  });

  it("1961", () => {
    const tz = Timezone.get("Europe/London");

    timeTypesTest((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1961, 3,26,1,59,59,0,   0), tz.toLocal(h.time(1961, 3,26,1,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1961, 3,26,3, 0, 0,0,3600), tz.toLocal(h.time(1961, 3,26,2, 0, 0,0,0)));
      assertEqualWithOffset(h.outputTime(1961,10,29,2,59,59,0,3600), tz.toLocal(h.time(1961,10,29,1,59,59,0,0)));
      assertEqualWithOffset(h.outputTime(1961,10,29,2, 0, 0,0,   0), tz.toLocal(h.time(1961,10,29,2, 0, 0,0,0)));

      assertEqualWithOffset(h.outputTime(1961, 3,26,1,59,59,0,   0), tz.utcToLocal(h.time(1961, 3,26,1,59,59)));
      assertEqualWithOffset(h.outputTime(1961, 3,26,3, 0, 0,0,3600), tz.utcToLocal(h.time(1961, 3,26,2, 0, 0)));
      assertEqualWithOffset(h.outputTime(1961,10,29,2,59,59,0,3600), tz.utcToLocal(h.time(1961,10,29,1,59,59)));
      assertEqualWithOffset(h.outputTime(1961,10,29,2, 0, 0,0,   0), tz.utcToLocal(h.time(1961,10,29,2, 0, 0)));

      assertEqualWithOffset(h.outputTime(1961, 3,26,1,59,59,0,"utc"), tz.localToUtc(h.time(1961, 3,26,1,59,59)));
      assertEqualWithOffset(h.outputTime(1961, 3,26,2, 0, 0,0,"utc"), tz.localToUtc(h.time(1961, 3,26,3, 0, 0)));
      assertEqualWithOffset(h.outputTime(1961,10,29,1,59,59,0,"utc"), tz.localToUtc(h.time(1961,10,29,2,59,59), true));
      assertEqualWithOffset(h.outputTime(1961,10,29,2,59,59,0,"utc"), tz.localToUtc(h.time(1961,10,29,2,59,59), false));
      assertEqualWithOffset(h.outputTime(1961,10,29,1, 0, 0,0,"utc"), tz.localToUtc(h.time(1961,10,29,2, 0, 0), true));
      assertEqualWithOffset(h.outputTime(1961,10,29,2, 0, 0,0,"utc"), tz.localToUtc(h.time(1961,10,29,2, 0, 0), false));

      assertRaises(PeriodNotFound, () => tz.localToUtc(h.time(1961, 3,26,2,0,0)));
      assertRaises(AmbiguousTime,  () => tz.localToUtc(h.time(1961,10,29,2,0,0)));

      expect(tz.periodFor(h.time(1961, 3,26,1,59,59,0,0)).zoneIdentifier).toBe("GMT");
      expect(tz.periodFor(h.time(1961, 3,26,2, 0, 0,0,0)).zoneIdentifier).toBe("BST");
      expect(tz.periodFor(h.time(1961,10,29,1,59,59,0,0)).zoneIdentifier).toBe("BST");
      expect(tz.periodFor(h.time(1961,10,29,2, 0, 0,0,0)).zoneIdentifier).toBe("GMT");

      expect(tz.periodForUtc(h.time(1961, 3,26,1,59,59)).zoneIdentifier).toBe("GMT");
      expect(tz.periodForUtc(h.time(1961, 3,26,2, 0, 0)).zoneIdentifier).toBe("BST");
      expect(tz.periodForUtc(h.time(1961,10,29,1,59,59)).zoneIdentifier).toBe("BST");
      expect(tz.periodForUtc(h.time(1961,10,29,2, 0, 0)).zoneIdentifier).toBe("GMT");

      expect(tz.periodForLocal(h.time(1961, 3,26,1,59,59)).zoneIdentifier).toBe("GMT");
      expect(tz.periodForLocal(h.time(1961, 3,26,3, 0, 0)).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(1961,10,29,2,59,59),  true).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(1961,10,29,2,59,59), false).zoneIdentifier).toBe("GMT");
      expect(tz.periodForLocal(h.time(1961,10,29,2, 0, 0),  true).zoneIdentifier).toBe("BST");
      expect(tz.periodForLocal(h.time(1961,10,29,2, 0, 0), false).zoneIdentifier).toBe("GMT");

      expect(tz.periodFor(h.time(1961, 3,26,1,59,59,0,0)).observedUtcOffset).toBe(0);
      expect(tz.periodFor(h.time(1961, 3,26,2, 0, 0,0,0)).observedUtcOffset).toBe(3600);
      expect(tz.periodFor(h.time(1961,10,29,1,59,59,0,0)).observedUtcOffset).toBe(3600);
      expect(tz.periodFor(h.time(1961,10,29,2, 0, 0,0,0)).observedUtcOffset).toBe(0);

      expect(tz.periodForUtc(h.time(1961, 3,26,1,59,59)).observedUtcOffset).toBe(0);
      expect(tz.periodForUtc(h.time(1961, 3,26,2, 0, 0)).observedUtcOffset).toBe(3600);
      expect(tz.periodForUtc(h.time(1961,10,29,1,59,59)).observedUtcOffset).toBe(3600);
      expect(tz.periodForUtc(h.time(1961,10,29,2, 0, 0)).observedUtcOffset).toBe(0);

      expect(tz.periodForLocal(h.time(1961, 3,26,1,59,59)).observedUtcOffset).toBe(0);
      expect(tz.periodForLocal(h.time(1961, 3,26,3, 0, 0)).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(1961,10,29,2,59,59),  true).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(1961,10,29,2,59,59), false).observedUtcOffset).toBe(0);
      expect(tz.periodForLocal(h.time(1961,10,29,2, 0, 0),  true).observedUtcOffset).toBe(3600);
      expect(tz.periodForLocal(h.time(1961,10,29,2, 0, 0), false).observedUtcOffset).toBe(0);

      const transitions = tz.transitionsUpTo(h.time(1962,1,1,0,0,0,0,0), h.time(1961,1,1,0,0,0,0,0));
      expect(transitions.length).toBe(2);
      assertEqualWithOffset(Timestamp.for(Time.utc(1961,3,26,2,0,0)), transitions[0].at());
      expect(transitions[0].previousOffset).toEqual(new TimezoneOffset(0,    0, "GMT"));
      expect(transitions[0].offset).toEqual(new TimezoneOffset(0, 3600, "BST"));
      assertEqualWithOffset(Timestamp.for(Time.utc(1961,10,29,2,0,0)), transitions[1].at());
      expect(transitions[1].previousOffset).toEqual(new TimezoneOffset(0, 3600, "BST"));
      expect(transitions[1].offset).toEqual(new TimezoneOffset(0,    0, "GMT"));

      const offsets = tz.offsetsUpTo(h.time(1962,1,1,0,0,0,0,0), h.time(1961,1,1,0,0,0,0,0));
      assertArraySameItems([new TimezoneOffset(0, 0, "GMT"), new TimezoneOffset(0, 3600, "BST")], offsets);
    });
  });

  it("time boundary", () => {
    const tz = Timezone.get("Europe/London");

    timeTypesTest("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffset(h.outputTime(1970,1,1,1,0,0,0,3600),     tz.toLocal(h.time(1970,1,1,0,0,0,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1,1,0,0,0,3600), tz.utcToLocal(h.time(1970,1,1,0,0,0)));
      assertEqualWithOffset(h.outputTime(1970,1,1,0,0,0,0,"utc"), tz.localToUtc(h.time(1970,1,1,1,0,0)));
    });
  });
});

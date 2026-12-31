import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from "vitest";
import { describeIfPg, PostgreSQLAdapter } from "./test-helper.js";
import { Range } from "../../../../lib/relation.js";
import { Base } from "../../../../lib/index.js";
import { defaultTimezone } from "../../../../lib/active-record.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { inTimeZone } from "../../helper.js";
import { Time as RubyTime } from "@blazetrails/date";
import { Float, Integer } from "../../../../lib/type.js";
import { Date as OidDate } from "../../../../lib/connection-adapters/postgresql/oid/date.js";
import { RangeType } from "../../../../lib/connection-adapters/postgresql/oid/range.js";
import { Timestamp } from "../../../../lib/connection-adapters/postgresql/oid/timestamp.js";
import { TimeZone, setZone, zone, BigDecimal } from "@blazetrails/activesupport";
import { fixtures } from "../../../support/use-fixtures.js";

beforeAll(() => {
  vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

fixtures({}, { useTransactionalTests: false });

describeIfPg("PostgreSQLAdapter", () => {
  let adapter: PostgreSQLAdapter;
  let PostgresqlRanges: any;
  let PostgresqlRangesTz: any;

  beforeEach(async () => {
    adapter = (await Base.leaseConnection()) as PostgreSQLAdapter;
    await adapter.execute(`DROP TABLE IF EXISTS postgresql_ranges`);
    await adapter.execute(`DROP TYPE IF EXISTS floatrange`);
    await adapter.execute(`DROP TYPE IF EXISTS stringrange`);
    await adapter.execute(`
      CREATE TYPE floatrange AS RANGE (
          subtype = float8,
          subtype_diff = float8mi
      )
    `);
    await adapter.execute(`
      CREATE TYPE stringrange AS RANGE (
          subtype = varchar
      )
    `);
    await adapter.execute(`
      CREATE TABLE postgresql_ranges (
        id serial primary key,
        date_range daterange,
        num_range numrange,
        ts_range tsrange,
        tstz_range tstzrange,
        ts_ranges tsrange[],
        tstz_ranges tstzrange[],
        int4_range int4range,
        int8_range int8range,
        float_range floatrange,
        string_range stringrange
      )
    `);
    await adapter.loadAdditionalTypes();
    class PostgresqlRangesCls extends Base {
      static tableName = "postgresql_ranges";
      static {
        this.attribute("id", "integer");
      }
    }
    await PostgresqlRangesCls.resetColumnInformation();
    await PostgresqlRangesCls.loadSchema();
    PostgresqlRanges = PostgresqlRangesCls;

    class PostgresqlRangesTzCls extends Base {
      static tableName = "postgresql_ranges";
      static timeZoneAwareAttributes = true;
      static timeZoneAwareTypes = [...Base.timeZoneAwareTypes, "tsrange", "tstzrange"];
      static {
        this.attribute("id", "integer");
      }
    }
    await PostgresqlRangesTzCls.loadSchema();
    PostgresqlRangesTz = PostgresqlRangesTzCls;
  });
  afterEach(() => {
    setZone(null);
  });
  afterEach(async () => {
    await adapter.execute(`DROP TABLE IF EXISTS postgresql_ranges`);
    await adapter.execute(`DROP TYPE IF EXISTS floatrange`);
    await adapter.execute(`DROP TYPE IF EXISTS stringrange`);
  });

  describe("PostgresqlRangeTest", () => {
    let connection: PostgreSQLAdapter;
    let newRange: any;
    let firstRange: any;
    let secondRange: any;
    let thirdRange: any;
    let fourthRange: any;
    let emptyRange: any;

    const insertRange = async (values: Record<string, unknown>) => {
      await connection.execute(`
          INSERT INTO postgresql_ranges (
            id,
            date_range,
            num_range,
            ts_range,
            tstz_range,
            int4_range,
            int8_range,
            float_range
          ) VALUES (
            ${values.id},
            '${values.date_range}',
            '${values.num_range}',
            '${values.ts_range}',
            '${values.tstz_range}',
            '${values.int4_range}',
            '${values.int8_range}',
            '${values.float_range}'
          )
        `);
    };

    const roundTrip = async (range: any, attribute: string, value: unknown) => {
      range[attribute] = value;
      expect(await range.save()).toBeTruthy();
      expect(await range.reload()).toBeTruthy();
    };

    const assertEqualRoundTrip = async (range: any, attribute: string, value: unknown) => {
      await roundTrip(range, attribute, value);
      expect(range[attribute]).toEqual(value);
    };

    const assertNilRoundTrip = async (range: any, attribute: string, value: unknown) => {
      await roundTrip(range, attribute, value);
      expect(range[attribute]).toBeNull();
    };

    beforeEach(async () => {
      connection = adapter;
      await insertRange({
        id: 101,
        date_range: "[''2012-01-02'', ''2012-01-04'']",
        num_range: "[0.1, 0.2]",
        ts_range: "[''2010-01-01 14:30'', ''2011-01-01 14:30'']",
        tstz_range: "[''2010-01-01 14:30:00+05'', ''2011-01-01 14:30:00-03'']",
        int4_range: "[1, 10]",
        int8_range: "[10, 100]",
        float_range: "[0.5, 0.7]",
      });

      await insertRange({
        id: 102,
        date_range: "[''2012-01-02'', ''2012-01-04'')",
        num_range: "[0.1, 0.2)",
        ts_range: "[''2010-01-01 14:30'', ''2011-01-01 14:30'')",
        tstz_range: "[''2010-01-01 14:30:00+05'', ''2011-01-01 14:30:00-03'')",
        int4_range: "[1, 10)",
        int8_range: "[10, 100)",
        float_range: "[0.5, 0.7)",
      });

      await insertRange({
        id: 103,
        date_range: "[''2012-01-02'',]",
        num_range: "[0.1,]",
        ts_range: "[''2010-01-01 14:30'',]",
        tstz_range: "[''2010-01-01 14:30:00+05'',]",
        int4_range: "[1,]",
        int8_range: "[10,]",
        float_range: "[0.5,]",
      });

      await insertRange({
        id: 104,
        date_range: "[,]",
        num_range: "[,]",
        ts_range: "[,]",
        tstz_range: "[,]",
        int4_range: "[,]",
        int8_range: "[,]",
        float_range: "[,]",
      });

      await insertRange({
        id: 105,
        date_range: "[''2012-01-02'', ''2012-01-02'')",
        num_range: "[0.1, 0.1)",
        ts_range: "[''2010-01-01 14:30'', ''2010-01-01 14:30'')",
        tstz_range: "[''2010-01-01 14:30:00+05'', ''2010-01-01 06:30:00-03'')",
        int4_range: "[1, 1)",
        int8_range: "[10, 10)",
        float_range: "[0.5, 0.5)",
      });

      newRange = new PostgresqlRanges();
      firstRange = await PostgresqlRanges.find(101);
      secondRange = await PostgresqlRanges.find(102);
      thirdRange = await PostgresqlRanges.find(103);
      fourthRange = await PostgresqlRanges.find(104);
      emptyRange = await PostgresqlRanges.find(105);
    });

    it("data type of range types", () => {
      expect(firstRange.columnForAttribute("date_range").type).toEqual("daterange");
      expect(firstRange.columnForAttribute("num_range").type).toEqual("numrange");
      expect(firstRange.columnForAttribute("ts_range").type).toEqual("tsrange");
      expect(firstRange.columnForAttribute("tstz_range").type).toEqual("tstzrange");
      expect(firstRange.columnForAttribute("int4_range").type).toEqual("int4range");
      expect(firstRange.columnForAttribute("int8_range").type).toEqual("int8range");
    });

    it("int4range values", () => {
      expect(firstRange.int4_range).toEqual(new Range(1, 11, true));
      expect(secondRange.int4_range).toEqual(new Range(1, 10, true));
      expect(thirdRange.int4_range).toEqual(new Range(1, Infinity, true));
      expect(fourthRange.int4_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.int4_range).toBeNull();
    });

    it("int8range values", () => {
      expect(firstRange.int8_range).toEqual(new Range(10, 101, true));
      expect(secondRange.int8_range).toEqual(new Range(10, 100, true));
      expect(thirdRange.int8_range).toEqual(new Range(10, Infinity, true));
      expect(fourthRange.int8_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.int8_range).toBeNull();
    });

    it("daterange values", () => {
      expect(firstRange.date_range).toEqual(
        new Range(
          Temporal.PlainDate.from("2012-01-02"),
          Temporal.PlainDate.from("2012-01-05"),
          true,
        ),
      );
      expect(secondRange.date_range).toEqual(
        new Range(
          Temporal.PlainDate.from("2012-01-02"),
          Temporal.PlainDate.from("2012-01-04"),
          true,
        ),
      );
      expect(thirdRange.date_range).toEqual(
        new Range<unknown>(Temporal.PlainDate.from("2012-01-02"), Infinity, true),
      );
      expect(fourthRange.date_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.date_range).toBeNull();
    });

    it("numrange values", () => {
      expect(firstRange.num_range).toEqual(new Range(new BigDecimal("0.1"), new BigDecimal("0.2")));
      expect(secondRange.num_range).toEqual(
        new Range(new BigDecimal("0.1"), new BigDecimal("0.2"), true),
      );
      expect(thirdRange.num_range).toEqual(
        new Range(new BigDecimal("0.1"), new BigDecimal("Infinity"), true),
      );
      expect(fourthRange.num_range).toEqual(
        new Range(new BigDecimal("-Infinity"), new BigDecimal("Infinity"), true),
      );
      expect(emptyRange.num_range).toBeNull();
    });

    it("tsrange values", () => {
      const tz = defaultTimezone();
      expect(firstRange.ts_range).toEqual(
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), RubyTime[tz](2011, 1, 1, 14, 30, 0)),
      );
      expect(secondRange.ts_range).toEqual(
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), RubyTime[tz](2011, 1, 1, 14, 30, 0), true),
      );
      expect(thirdRange.ts_range).toEqual(
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), null, true),
      );
      expect(fourthRange.ts_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.ts_range).toBeNull();
    });

    it("tstzrange values", () => {
      expect(firstRange.tstz_range).toEqual(
        new Range(
          RubyTime.parse("2010-01-01 09:30:00 UTC"),
          RubyTime.parse("2011-01-01 17:30:00 UTC"),
        ),
      );
      expect(secondRange.tstz_range).toEqual(
        new Range(
          RubyTime.parse("2010-01-01 09:30:00 UTC"),
          RubyTime.parse("2011-01-01 17:30:00 UTC"),
          true,
        ),
      );
      expect(thirdRange.tstz_range).toEqual(
        new Range(RubyTime.parse("2010-01-01 09:30:00 UTC"), null, true),
      );
      expect(fourthRange.tstz_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.tstz_range).toBeNull();
    });

    it("custom range values", () => {
      expect(firstRange.float_range).toEqual(new Range(0.5, 0.7));
      expect(secondRange.float_range).toEqual(new Range(0.5, 0.7, true));
      expect(thirdRange.float_range).toEqual(new Range(0.5, Infinity, true));
      expect(fourthRange.float_range).toEqual(new Range(-Infinity, Infinity, true));
      expect(emptyRange.float_range).toBeNull();
    });

    it("timezone awareness tzrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ tstz_range: new Range(timeString, timeString) });
        expect(record.tstz_range).toEqual(new Range(time, time));
        expect(record.tstz_range.begin.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.tstz_range).toEqual(new Range(time, time));
        expect(record.tstz_range.begin.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone awareness endless tzrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ tstz_range: new Range(timeString, null) });
        expect(record.tstz_range).toEqual(new Range(time, null));
        expect(record.tstz_range.begin.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.tstz_range).toEqual(new Range(time, null));
        expect(record.tstz_range.begin.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone awareness beginless tzrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ tstz_range: new Range(null, timeString) });
        expect(record.tstz_range).toEqual(new Range(null, time));
        expect(record.tstz_range.end.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.tstz_range).toEqual(new Range(null, time));
        expect(record.tstz_range.end.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone array awareness tzrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();

        const fromTimeString = (zone() as TimeZone).now().toString();
        const fromTime = (zone() as TimeZone).parse(fromTimeString)!;
        const toTimeString = fromTime.advance({ hours: 1 }).toString();
        const toTime = (zone() as TimeZone).parse(toTimeString)!;

        const record = new PostgresqlRangesTz({
          tstz_ranges: [
            new Range(fromTimeString, toTimeString, true),
            new Range(fromTimeString, toTimeString),
            new Range(fromTimeString, null, true),
            new Range(null, toTimeString),
          ],
        });
        expect(record.tstz_ranges).toEqual([
          new Range(fromTime, toTime, true),
          new Range(fromTime, toTime),
          new Range(fromTime, null, true),
          new Range(null, toTime),
        ]);
        for (const range of record.tstz_ranges) {
          if (range.begin) expect(range.begin.timeZone).toEqual(TimeZone.find(tz));
          if (range.end) expect(range.end.timeZone).toEqual(TimeZone.find(tz));
        }

        await record.saveBang();
        await record.reload();

        expect(record.tstz_ranges).toEqual([
          new Range(fromTime, toTime, true),
          new Range(fromTime, toTime),
          new Range(fromTime, null, true),
          new Range(null, toTime),
        ]);
        for (const range of record.tstz_ranges) {
          if (range.begin) expect(range.begin.timeZone).toEqual(TimeZone.find(tz));
          if (range.end) expect(range.end.timeZone).toEqual(TimeZone.find(tz));
        }
      });
    });

    it("create tstzrange", async () => {
      const tstzrange = new Range(
        RubyTime.parse("2010-01-01 14:30:00 +0100"),
        RubyTime.parse("2011-02-02 14:30:00 CDT"),
        true,
      );
      await roundTrip(newRange, "tstz_range", tstzrange);
      expect(tstzrange).toEqual(newRange.tstz_range);
      expect(
        new Range(
          RubyTime.parse("2010-01-01 13:30:00 UTC"),
          RubyTime.parse("2011-02-02 19:30:00 UTC"),
          true,
        ),
      ).toEqual(newRange.tstz_range);
    });

    it("update tstzrange", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "tstz_range",
        new Range(
          RubyTime.parse("2010-01-01 14:30:00 CDT"),
          RubyTime.parse("2011-02-02 14:30:00 CET"),
          true,
        ),
      );
      await assertNilRoundTrip(
        firstRange,
        "tstz_range",
        new Range(
          RubyTime.parse("2010-01-01 14:30:00 +0100"),
          RubyTime.parse("2010-01-01 13:30:00 +0000"),
          true,
        ),
      );
    });

    it("escaped tstzrange", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "tstz_range",
        new Range(
          RubyTime.parse("-1000-01-01 14:30:00 CDT"),
          RubyTime.parse("2020-02-02 14:30:00 CET"),
          true,
        ),
      );
    });

    it("unbounded tstzrange", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "tstz_range",
        new Range(RubyTime.parse("2010-01-01 14:30:00 CDT"), null, true),
      );
      await assertEqualRoundTrip(
        firstRange,
        "tstz_range",
        new Range(null, RubyTime.parse("2010-01-01 14:30:00 CDT")),
      );
    });

    it("create tsrange", async () => {
      const tz = defaultTimezone();
      await assertEqualRoundTrip(
        newRange,
        "ts_range",
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), RubyTime[tz](2011, 2, 2, 14, 30, 0), true),
      );
    });

    it("update tsrange", async () => {
      const tz = defaultTimezone();
      await assertEqualRoundTrip(
        firstRange,
        "ts_range",
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), RubyTime[tz](2011, 2, 2, 14, 30, 0), true),
      );
      await assertNilRoundTrip(
        firstRange,
        "ts_range",
        new Range(RubyTime[tz](2010, 1, 1, 14, 30, 0), RubyTime[tz](2010, 1, 1, 14, 30, 0), true),
      );
    });

    it("escaped tsrange", async () => {
      const tz = defaultTimezone();
      await assertEqualRoundTrip(
        firstRange,
        "ts_range",
        new Range(RubyTime[tz](-1000, 1, 1, 14, 30, 0), RubyTime[tz](2020, 2, 2, 14, 30, 0), true),
      );
    });

    it("unbounded tsrange", async () => {
      const time = RubyTime[defaultTimezone()](2010, 1, 1, 14, 30, 0);

      await assertEqualRoundTrip(firstRange, "ts_range", new Range(time, null));
      await assertEqualRoundTrip(firstRange, "ts_range", new Range(time, null, true));
      await assertEqualRoundTrip(firstRange, "ts_range", new Range(null, time));
      await assertEqualRoundTrip(firstRange, "ts_range", new Range(null, time, true));
    });

    it("timezone awareness tsrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ ts_range: new Range(timeString, timeString) });
        expect(record.ts_range).toEqual(new Range(time, time));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.ts_range).toEqual(new Range(time, time));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone awareness endless tsrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ ts_range: new Range(timeString, null, true) });
        expect(record.ts_range).toEqual(new Range(time, null, true));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.ts_range).toEqual(new Range(time, null, true));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone awareness beginless tsrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = (zone() as TimeZone).now().toString();
        const time = (zone() as TimeZone).parse(timeString)!;

        const record = new PostgresqlRangesTz({ ts_range: new Range(null, timeString) });
        expect(record.ts_range).toEqual(new Range(null, time));
        expect(record.ts_range.end.timeZone).toEqual(TimeZone.find(tz));

        await record.saveBang();
        await record.reload();

        expect(record.ts_range).toEqual(new Range(null, time));
        expect(record.ts_range.end.timeZone).toEqual(TimeZone.find(tz));
      });
    });

    it("timezone array awareness tsrange", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();

        const fromTimeString = (zone() as TimeZone).now().toString();
        const fromTime = (zone() as TimeZone).parse(fromTimeString)!;
        const toTimeString = fromTime.advance({ hours: 1 }).toString();
        const toTime = (zone() as TimeZone).parse(toTimeString)!;

        const record = new PostgresqlRangesTz({
          ts_ranges: [
            new Range(fromTimeString, toTimeString, true),
            new Range(fromTimeString, toTimeString),
            new Range(fromTimeString, null, true),
            new Range(null, toTimeString),
          ],
        });
        expect(record.ts_ranges).toEqual([
          new Range(fromTime, toTime, true),
          new Range(fromTime, toTime),
          new Range(fromTime, null, true),
          new Range(null, toTime),
        ]);
        for (const range of record.ts_ranges) {
          if (range.begin) expect(range.begin.timeZone).toEqual(TimeZone.find(tz));
          if (range.end) expect(range.end.timeZone).toEqual(TimeZone.find(tz));
        }

        await record.saveBang();
        await record.reload();

        expect(record.ts_ranges).toEqual([
          new Range(fromTime, toTime, true),
          new Range(fromTime, toTime),
          new Range(fromTime, null, true),
          new Range(null, toTime),
        ]);
        for (const range of record.ts_ranges) {
          if (range.begin) expect(range.begin.timeZone).toEqual(TimeZone.find(tz));
          if (range.end) expect(range.end.timeZone).toEqual(TimeZone.find(tz));
        }
      });
    });

    it("create tstzrange preserve usec", async () => {
      const tstzrange = new Range(
        RubyTime.parse("2010-01-01 14:30:00.670277 +0100"),
        RubyTime.parse("2011-02-02 14:30:00.745125 CDT"),
        true,
      );
      await roundTrip(newRange, "tstz_range", tstzrange);
      expect(tstzrange).toEqual(newRange.tstz_range);
      expect(
        new Range(
          RubyTime.parse("2010-01-01 13:30:00.670277 UTC"),
          RubyTime.parse("2011-02-02 19:30:00.745125 UTC"),
          true,
        ),
      ).toEqual(newRange.tstz_range);
    });

    it("update tstzrange preserve usec", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "tstz_range",
        new Range(
          RubyTime.parse("2010-01-01 14:30:00.245124 CDT"),
          RubyTime.parse("2011-02-02 14:30:00.451274 CET"),
          true,
        ),
      );
      await assertNilRoundTrip(
        firstRange,
        "tstz_range",
        new Range(
          RubyTime.parse("2010-01-01 14:30:00.245124 +0100"),
          RubyTime.parse("2010-01-01 13:30:00.245124 +0000"),
          true,
        ),
      );
    });

    it("create tsrange preserve usec", async () => {
      const tz = defaultTimezone();
      await assertEqualRoundTrip(
        newRange,
        "ts_range",
        new Range(
          RubyTime[tz](2010, 1, 1, 14, 30, 0, 125435),
          RubyTime[tz](2011, 2, 2, 14, 30, 0, 225435),
          true,
        ),
      );
    });

    it("update tsrange preserve usec", async () => {
      const tz = defaultTimezone();
      await assertEqualRoundTrip(
        firstRange,
        "ts_range",
        new Range(
          RubyTime[tz](2010, 1, 1, 14, 30, 0, 142432),
          RubyTime[tz](2011, 2, 2, 14, 30, 0, 224242),
          true,
        ),
      );
      await assertNilRoundTrip(
        firstRange,
        "ts_range",
        new Range(
          RubyTime[tz](2010, 1, 1, 14, 30, 0, 142432),
          RubyTime[tz](2010, 1, 1, 14, 30, 0, 142432),
          true,
        ),
      );
    });

    it("timezone awareness tsrange preserve usec", async () => {
      const tz = "Pacific Time (US & Canada)";

      await inTimeZone(tz, async () => {
        await PostgresqlRangesTz.resetColumnInformation();
        await PostgresqlRangesTz.loadSchema();
        const timeString = "2017-09-26 07:30:59.132451 -0700";
        const time = (zone() as TimeZone).parse(timeString)!;
        expect(time.usec > 0).toBeTruthy();

        const record = new PostgresqlRangesTz({ ts_range: new Range(timeString, timeString) });
        expect(record.ts_range).toEqual(new Range(time, time));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));
        expect(record.ts_range.begin.usec).toEqual(time.usec);

        await record.saveBang();
        await record.reload();

        expect(record.ts_range).toEqual(new Range(time, time));
        expect(record.ts_range.begin.timeZone).toEqual(TimeZone.find(tz));
        expect(record.ts_range.begin.usec).toEqual(time.usec);
      });
    });

    it("create numrange", async () => {
      await assertEqualRoundTrip(
        newRange,
        "num_range",
        new Range(new BigDecimal("0.5"), new BigDecimal("1"), true),
      );
    });

    it("update numrange", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "num_range",
        new Range(new BigDecimal("0.5"), new BigDecimal("1"), true),
      );
      await assertNilRoundTrip(
        firstRange,
        "num_range",
        new Range(new BigDecimal("0.5"), new BigDecimal("0.5"), true),
      );
    });

    it("create daterange", async () => {
      await assertEqualRoundTrip(
        newRange,
        "date_range",
        new Range(
          Temporal.PlainDate.from("2012-01-01"),
          Temporal.PlainDate.from("2013-01-01"),
          true,
        ),
      );
    });

    it("update daterange", async () => {
      await assertEqualRoundTrip(
        firstRange,
        "date_range",
        new Range(
          Temporal.PlainDate.from("2012-02-03"),
          Temporal.PlainDate.from("2012-02-10"),
          true,
        ),
      );
      await assertNilRoundTrip(
        firstRange,
        "date_range",
        new Range(
          Temporal.PlainDate.from("2012-02-03"),
          Temporal.PlainDate.from("2012-02-03"),
          true,
        ),
      );
    });

    it("create int4range", async () => {
      await assertEqualRoundTrip(newRange, "int4_range", new Range(3, 50, true));
    });

    it("update int4range", async () => {
      await assertEqualRoundTrip(firstRange, "int4_range", new Range(6, 10, true));
      await assertNilRoundTrip(firstRange, "int4_range", new Range(3, 3, true));
    });

    it("create int8range", async () => {
      await assertEqualRoundTrip(newRange, "int8_range", new Range(30, 50, true));
    });

    it("update int8range", async () => {
      await assertEqualRoundTrip(firstRange, "int8_range", new Range(60000, 10000000, true));
      await assertNilRoundTrip(firstRange, "int8_range", new Range(39999, 39999, true));
    });

    it("exclude beginning for subtypes without succ method is not supported", async () => {
      await expect(PostgresqlRanges.createBang({ num_range: "(0.1, 0.2]" })).rejects.toThrow(
        ArgumentError,
      );
      await expect(PostgresqlRanges.createBang({ float_range: "(0.5, 0.7]" })).rejects.toThrow(
        ArgumentError,
      );
      await expect(PostgresqlRanges.createBang({ int4_range: "(1, 10]" })).rejects.toThrow(
        ArgumentError,
      );
      await expect(PostgresqlRanges.createBang({ int8_range: "(10, 100]" })).rejects.toThrow(
        ArgumentError,
      );
      await expect(
        PostgresqlRanges.createBang({ date_range: "('2012-01-02', '2012-01-04']" }),
      ).rejects.toThrow(ArgumentError);
      await expect(
        PostgresqlRanges.createBang({ ts_range: "('2010-01-01 14:30', '2011-01-01 14:30']" }),
      ).rejects.toThrow(ArgumentError);
      await expect(
        PostgresqlRanges.createBang({
          tstz_range: "('2010-01-01 14:30:00+05', '2011-01-01 14:30:00-03']",
        }),
      ).rejects.toThrow(ArgumentError);
    });

    it("where by attribute with range", async () => {
      const range = new Range(1, 100);
      const record = await PostgresqlRanges.createBang({ int4_range: range });
      expect((await PostgresqlRanges.where({ int4_range: range }).take()).id).toEqual(record.id);
    });

    it("where by attribute with range in array", async () => {
      const range = new Range(1, 100);
      const record = await PostgresqlRanges.createBang({ int4_range: range });
      expect((await PostgresqlRanges.where({ int4_range: [range] }).take()).id).toEqual(record.id);
    });

    it("update all with ranges", async () => {
      await PostgresqlRanges.createBang();

      await PostgresqlRanges.updateAll({ int8_range: new Range(1, 100) });

      expect((await PostgresqlRanges.first()).int8_range).toEqual(new Range(1, 101, true));
    });

    it("ranges correctly escape input", async () => {
      const range = new Range("-1,2]'; DROP TABLE postgresql_ranges; --", "a");
      await PostgresqlRanges.updateAll({ int8_range: range });

      await expect(PostgresqlRanges.first()).resolves.not.toThrow();
    });

    it("ranges correctly unescape output", async () => {
      await connection.execute(`
          INSERT INTO postgresql_ranges (id, string_range)
          VALUES (106, '["ca""t","do\\\\g")')
        `);

      const escapedRange = await PostgresqlRanges.find(106);
      expect(escapedRange.string_range).toEqual(new Range('ca"t', "do\\g", true));
    });

    it("ranges correctly parse quoted bounds with commas", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (107, '["a,b","c,d")')
      `);
      expect((await PostgresqlRanges.find(107)).string_range).toEqual(
        new Range("a,b", "c,d", true),
      );
    });

    it("ranges parse quoted bounds with commas quotes and backslashes", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (108, '["a,""b","c\\\\,d")')
      `);
      expect((await PostgresqlRanges.find(108)).string_range).toEqual(
        new Range('a,"b', "c\\,d", true),
      );
    });

    it("ranges parse partially quoted bounds with commas", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (109, '["x,y",z)')
      `);
      expect((await PostgresqlRanges.find(109)).string_range).toEqual(new Range("x,y", "z", true));
    });

    it("ranges parse open bounds with commas", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (110, '["a,b",)')
      `);
      expect((await PostgresqlRanges.find(110)).string_range).toEqual(new Range("a,b", null, true));
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (111, '[,"c,d")')
      `);
      expect((await PostgresqlRanges.find(111)).string_range).toEqual(new Range(null, "c,d", true));
    });

    it("ranges parse bounds containing newlines", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (112, stringrange('a' || chr(10) || 'b', 'c' || chr(10) || 'd', '[)'))
      `);
      expect((await PostgresqlRanges.find(112)).string_range).toEqual(
        new Range("a\nb", "c\nd", true),
      );
    });

    it("ranges parse empty string bounds", async () => {
      await connection.execute(`
        INSERT INTO postgresql_ranges (id, string_range)
        VALUES (113, '["","z")')
      `);
      expect((await PostgresqlRanges.find(113)).string_range).toEqual(new Range("", "z", true));
    });

    it("infinity values", async () => {
      await PostgresqlRanges.createBang({
        int4_range: new Range(1, Infinity),
        int8_range: new Range(-Infinity, 0),
        float_range: new Range(-Infinity, Infinity),
      });

      const record = await PostgresqlRanges.first();

      expect(record.int4_range).toEqual(new Range(1, Infinity, true));
      expect(record.int8_range).toEqual(new Range(-Infinity, 1, true));
      expect(record.float_range).toEqual(new Range(-Infinity, Infinity, true));
    });

    it("endless range values", async () => {
      let record = await PostgresqlRanges.createBang({
        int4_range: new Range(1, null),
        int8_range: new Range(10, null),
        float_range: new Range(0.5, null),
      });

      record = await PostgresqlRanges.find(record.id);

      expect(record.int4_range).toEqual(new Range(1, Infinity, true));
      expect(record.int8_range).toEqual(new Range(10, Infinity, true));
      expect(record.float_range).toEqual(new Range(0.5, Infinity, true));
    });

    it("empty string range values", async () => {
      let record = await PostgresqlRanges.createBang({
        int4_range: "",
        int8_range: "",
        float_range: "",
      });

      record = await PostgresqlRanges.find(record.id);

      expect(record.int4_range).toBeNull();
      expect(record.int8_range).toBeNull();
      expect(record.float_range).toBeNull();
    });

    it("type cast for schema with integer subtype", () => {
      const type = new RangeType(new Integer(), "int4range");
      expect(type.typeCastForSchema(new Range(1, 10, true))).toEqual("new Range(1, 10, true)");
      expect(type.typeCastForSchema(new Range(1, 10))).toEqual("new Range(1, 10)");
    });

    it("type cast for schema with date subtype", () => {
      const type = new RangeType(new OidDate(), "daterange");
      expect(
        type.typeCastForSchema(
          new Range(
            Temporal.PlainDate.from("2024-01-01"),
            Temporal.PlainDate.from("2025-01-01"),
            true,
          ),
        ),
      ).toEqual('new Range("2024-01-01", "2025-01-01", true)');
    });

    it("type cast for schema with timestamp subtype", () => {
      const type = new RangeType(new Timestamp(), "tsrange");
      expect(
        type.typeCastForSchema(new Range(RubyTime.utc(2024, 1, 1), RubyTime.utc(2025, 1, 1), true)),
      ).toEqual('new Range("2024-01-01 00:00:00", "2025-01-01 00:00:00", true)');
    });

    it("type cast for schema with infinity", () => {
      const type = new RangeType(new Float(), "numrange");
      expect(type.typeCastForSchema(new Range(-Infinity, Infinity))).toEqual(
        "new Range(-Infinity, Infinity)",
      );
    });

    it("type cast for schema with nil bounds", () => {
      const type = new RangeType(new Integer(), "int4range");
      expect(type.typeCastForSchema(new Range(null, 10))).toEqual("new Range(null, 10)");
      expect(type.typeCastForSchema(new Range(1, null))).toEqual("new Range(1, null)");
    });

    it("type cast for schema with infinity date range", () => {
      const type = new RangeType(new OidDate(), "daterange");
      expect(
        type.typeCastForSchema(
          new Range<unknown>(-Infinity, Temporal.PlainDate.from("2025-01-01"), true),
        ),
      ).toEqual('new Range(null, "2025-01-01", true)');
      expect(
        type.typeCastForSchema(
          new Range<unknown>(Temporal.PlainDate.from("2024-01-01"), Infinity, true),
        ),
      ).toEqual('new Range("2024-01-01", null, true)');
    });

    it("type cast for schema with nil date range", () => {
      const type = new RangeType(new OidDate(), "daterange");
      expect(
        type.typeCastForSchema(new Range(null, Temporal.PlainDate.from("2025-01-01"), true)),
      ).toEqual('new Range(null, "2025-01-01", true)');
      expect(
        type.typeCastForSchema(new Range(Temporal.PlainDate.from("2024-01-01"), null, true)),
      ).toEqual('new Range("2024-01-01", null, true)');
    });

    // PERMANENT-SKIP: RubyVM::InstructionSequence.compile checks that the literal parses as Ruby; Node has no Ruby parser.
    it.skip("type cast for schema returns valid ruby", () => {});
  });
});

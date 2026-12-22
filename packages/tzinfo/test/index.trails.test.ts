import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { NotImplementedError, Rational } from "@blazetrails/ruby-compat";
import {
  InvalidTimezoneIdentifier,
  type LinkedTimezoneInfo,
  TZInfo,
  Timezone,
} from "../lib/index.js";
import { assertSubProcessReturns } from "./support/test-utils.js";

describe("Timezone offsets and abbreviations around a transition", () => {
  it("starts an interval at its transition and ends it just before the next", () => {
    const zone = Timezone.get("America/New_York");
    const boundary = 1_710_054_000_000;
    expect(zone.abbr(Time.at(new Rational(boundary - 3_600_000, 1000)))).toBe("EST");
    expect(zone.abbr(Time.at(new Rational(boundary, 1000)))).toBe("EDT");
    expect(zone.abbr(Time.at(new Rational(boundary - 1, 1000)))).toBe("EST");
    expect(zone.observedUtcOffset(Time.at(new Rational(boundary - 1, 1000)))).toBe(-18000);
    expect(zone.observedUtcOffset(Time.at(new Rational(boundary, 1000)))).toBe(-14400);
  });
});

describe("Timezone offsets past the last transition tzinfo-data defines", () => {
  it("keeps the southern summer offset across a year end", () => {
    const zone = Timezone.get("America/Santiago");
    expect(zone.observedUtcOffset(Time.at(new Rational(Date.UTC(2038, 11, 1), 1000)))).toBe(-10800);
    expect(zone.observedUtcOffset(Time.at(new Rational(Date.UTC(2039, 9, 1), 1000)))).toBe(-10800);
    expect(zone.localToUtc(Time.utc(2039, 1, 3, 4, 15)).toS()).toBe("2039-01-03 07:15:00 UTC");
  });

  it("holds the last defined offset", () => {
    const zone = Timezone.get("Europe/London");
    expect(zone.observedUtcOffset(Time.at(new Rational(Date.UTC(2076, 5, 1), 1000)))).toBe(3600);
    expect(zone.observedUtcOffset(Time.at(new Rational(Date.UTC(2120, 6, 1), 1000)))).toBe(0);
    expect(
      Timezone.get("Europe/Berlin")
        .utcToLocal(Time.utc(2594, 7, 1, 12))
        .toS(),
    ).toBe("2594-07-01 13:00:00 +0100");
  });
});

describe("Timezone abbreviations answer tzdata's, as TZInfo does", () => {
  it("answers the offsets up to a time", () => {
    expect(
      Timezone.get("Europe/London")
        .offsetsUpTo(Time.utc(2020, 1, 1))
        .map((o) => [o.baseUtcOffset, o.stdOffset, o.abbreviation]),
    ).toEqual([
      [-75, 0, "LMT"],
      [0, 0, "GMT"],
      [0, 3600, "BST"],
      [0, 7200, "BDST"],
      [3600, 0, "BST"],
    ]);
  });

  it("answers -05 for Etc/GMT+5 and GMT for Etc/GMT", () => {
    const at = Time.at(new Rational(1_700_000_000_000, 1000));
    expect(Timezone.get("Etc/GMT+5").abbr(at)).toBe("-05");
    expect(Timezone.get("Etc/GMT").abbr(at)).toBe("GMT");
    expect(Timezone.get("Etc/GMT+5").periodForUtc(Time.at(1_700_000_000)).abbreviation).toBe("-05");
    expect(Timezone.get("Etc/GMT").periodForUtc(Time.at(1_700_000_000)).abbreviation).toBe("GMT");
  });

  it("rejects an identifier Intl accepts but tzdata has no zone for", () => {
    expect(() => Timezone.get("+05:00")).toThrow(InvalidTimezoneIdentifier);
  });

  it("rejects an identifier that differs from a tzdata zone only in case", () => {
    expect(() => Timezone.get("america/new_york")).toThrow(InvalidTimezoneIdentifier);
  });
});

describe("tzinfo/data loaded on first use", () => {
  it("loads the indexes with the data source and each definition with its zone", async () => {
    await assertSubProcessReturns(
      [
        "undefined",
        "TZInfo::DataSources::RubyDataSource",
        "Indexes,VERSION,Version",
        "Etc/UTC",
        "UTC",
        "Etc/UTC",
        "Etc,UTC",
        "UTC",
      ],
      async (puts) => {
        const { rbModName } = await import("@blazetrails/ruby-compat");
        const { TZInfo } = await import("../lib/index.js");
        const loaded = TZInfo as unknown as {
          Data?: { Definitions: { Etc: object } };
        };
        puts(loaded.Data);
        const dataSource = TZInfo.DataSource.get();
        puts(rbModName(dataSource.constructor));
        puts(Object.keys(loaded.Data!).sort());
        const link = dataSource.getTimezoneInfo("UTC") as LinkedTimezoneInfo;
        puts(link.linkToIdentifier);
        puts(Object.keys(loaded.Data!.Definitions));
        puts(dataSource.getTimezoneInfo(link.linkToIdentifier).identifier);
        puts(Object.keys(loaded.Data!.Definitions).sort());
        puts(Object.keys(loaded.Data!.Definitions.Etc));
      },
    );
  });

  it("raises InvalidTimezoneIdentifier for an unknown zone", () => {
    expect(() =>
      new TZInfo.DataSources.RubyDataSource().getTimezoneInfo("Nowhere/Special"),
    ).toThrow(InvalidTimezoneIdentifier);
  });

  it("provides every zone through tzinfo/data/all where nothing can be required", async () => {
    await assertSubProcessReturns(["Europe/London"], async (puts) => {
      const { registerFeatureLoad } = await import("@blazetrails/ruby-compat/load");
      const { TZInfo } = await import("../lib/index.js");
      registerFeatureLoad("tzinfo/data", () => false);
      await import("@blazetrails/tzinfo/data/all");
      puts(TZInfo.DataSource.get().getTimezoneInfo("Europe/London").identifier);
    });
  }, 60_000);

  it("rejects the zoneinfo data source", () => {
    expect(() => TZInfo.DataSource.set("zoneinfo")).toThrow(NotImplementedError);
  });
});

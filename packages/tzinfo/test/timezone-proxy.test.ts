import { Time } from "@blazetrails/date";
import { Marshal } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import {
  DataSource,
  DataTimezone,
  InvalidTimezoneIdentifier,
  LinkedTimezone,
  RubyDataSource,
  Timezone,
  TimezoneProxy,
} from "../lib/index.js";
import { assertEqualWithOffset, assertNothingRaised, assertRaises } from "./support/test-utils.js";

function assertRaisesInvalidTimezoneIdentifier(identifier: string, block: () => unknown) {
  const error = assertRaises(InvalidTimezoneIdentifier, block);
  expect(error.message).toMatch(
    new RegExp(`\\b${identifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`),
  );
}

describe("TCTimezoneProxy", () => {
  for (const encoding of ["iso 8859 1", "utf 8", "utf 16"]) {
    it(`not exist with ${encoding} encoded identifier`, () => {
      const identifier = "Nothing/Special";
      const proxy = new TimezoneProxy(identifier);
      const t = Time.utc(2006, 1, 1, 0, 0, 0);
      expect(proxy.identifier).toBe(identifier);
      expect(proxy.name).toBe(identifier);
      expect(proxy.friendlyIdentifier()).toBe("Nothing - Special");
      expect(proxy.toString()).toBe("Nothing - Special");

      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.canonicalIdentifier);
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.canonicalZone());
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.currentPeriod());
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.currentPeriodAndTime());
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.currentTimeAndPeriod());
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.localToUtc(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.now());
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.offsetsUpTo(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodFor(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodForLocal(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodForUtc(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodsForLocal(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.strftime("%Z", t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.toLocal(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.transitionsUpTo(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.utcToLocal(t));
    });

    it(`valid with ${encoding} encoded identifier`, () => {
      const proxy = new TimezoneProxy("Europe/London");
      const real = Timezone.get("Europe/London");

      const t1 = Time.utc(2005, 8, 1, 0, 0, 0);
      const t2 = Time.utc(2004, 8, 1, 0, 0, 0);

      expect(proxy.canonicalIdentifier).toBe(real.canonicalIdentifier);
      expect(proxy.canonicalZone().equals(real.canonicalZone())).toBe(true);
      assertNothingRaised(() => proxy.currentPeriod());
      assertNothingRaised(() => proxy.currentPeriodAndTime());
      assertNothingRaised(() => proxy.currentTimeAndPeriod());
      expect(proxy.friendlyIdentifier(true)).toBe(real.friendlyIdentifier(true));
      expect(proxy.friendlyIdentifier(false)).toBe(real.friendlyIdentifier(false));
      expect(proxy.friendlyIdentifier()).toBe(real.friendlyIdentifier());
      expect(proxy.identifier).toBe(real.identifier);
      assertEqualWithOffset(real.localToUtc(t1), proxy.localToUtc(t1));
      expect(proxy.name).toBe(real.name);
      assertNothingRaised(() => proxy.now());
      expect(proxy.offsetsUpTo(t1)).toEqual(real.offsetsUpTo(t1));
      expect(proxy.offsetsUpTo(t1, t2)).toEqual(real.offsetsUpTo(t1, t2));
      expect(proxy.periodFor(t1)).toEqual(real.periodFor(t1));
      expect(proxy.periodForLocal(t1)).toEqual(real.periodForLocal(t1));
      expect(proxy.periodForUtc(t1)).toEqual(real.periodForUtc(t1));
      expect(proxy.periodsForLocal(t1)).toEqual(real.periodsForLocal(t1));
      expect(proxy.strftime("%Z", t1)).toBe(real.strftime("%Z", t1));
      assertEqualWithOffset(real.toLocal(t1), proxy.toLocal(t1));
      expect(proxy.toString()).toBe(real.toString());
      expect(proxy.transitionsUpTo(t1)).toEqual(real.transitionsUpTo(t1));
      expect(proxy.transitionsUpTo(t1, t2)).toEqual(real.transitionsUpTo(t1, t2));
      assertEqualWithOffset(real.utcToLocal(t1), proxy.utcToLocal(t1));

      expect(real.equals(proxy)).toBeTruthy();
      expect(proxy.equals(real)).toBeTruthy();
      expect(real.compareTo(proxy)).toBe(0);
      expect(proxy.compareTo(real)).toBe(0);
    });
  }

  it("canonical linked", () => {
    const real = Timezone.get("UTC");
    const proxy = new TimezoneProxy("UTC");

    expect(proxy.canonicalZone()).toBeInstanceOf(DataTimezone);

    /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- tc_timezone_proxy.rb:92 branches on the data source */
    if (real instanceof LinkedTimezone) {
      expect(proxy.canonicalIdentifier).toBe("Etc/UTC");
      expect(proxy.canonicalZone().identifier).toBe("Etc/UTC");
    } else {
      if (DataSource.get() instanceof RubyDataSource) {
        throw new Error("Non-LinkedTimezone instance returned for UTC using RubyDataSource");
      }

      expect(proxy.canonicalIdentifier).toBe("UTC");
      expect(proxy.canonicalZone().identifier).toBe("UTC");
    }
    /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
  });

  it("after freeze", () => {
    const proxy = new TimezoneProxy("Europe/London");
    const real = Timezone.get("Europe/London");
    const t = Time.utc(2017, 6, 1);
    Object.freeze(proxy);
    expect(proxy.identifier).toBe("Europe/London");
    expect(proxy.utcToLocal(t).equals(real.utcToLocal(t))).toBe(true);
  });

  it("equals", () => {
    expect(new TimezoneProxy("Europe/London").equals(new TimezoneProxy("Europe/London"))).toBe(
      true,
    );
    expect(new TimezoneProxy("Europe/London").equals(new TimezoneProxy("Europe/Paris"))).toBe(
      false,
    );
    expect(!new TimezoneProxy("Europe/London").equals({})).toBeTruthy();
  });

  it("compare", () => {
    expect(new TimezoneProxy("Europe/London").compareTo(new TimezoneProxy("Europe/London"))).toBe(
      0,
    );
    expect(Timezone.get("Europe/London").compareTo(new TimezoneProxy("Europe/London"))).toBe(0);
    expect(new TimezoneProxy("Europe/London").compareTo(Timezone.get("Europe/London"))).toBe(0);
    expect(new TimezoneProxy("Europe/London").compareTo(new TimezoneProxy("Europe/Paris"))).toBe(
      -1,
    );
    expect(Timezone.get("Europe/London").compareTo(new TimezoneProxy("Europe/Paris"))).toBe(-1);
    expect(new TimezoneProxy("Europe/London").compareTo(Timezone.get("Europe/Paris"))).toBe(-1);
    expect(new TimezoneProxy("Europe/Paris").compareTo(new TimezoneProxy("Europe/London"))).toBe(1);
    expect(Timezone.get("Europe/Paris").compareTo(new TimezoneProxy("Europe/London"))).toBe(1);
    expect(new TimezoneProxy("Europe/Paris").compareTo(Timezone.get("Europe/London"))).toBe(1);
    expect(new TimezoneProxy("America/New_York").compareTo(new TimezoneProxy("Europe/Paris"))).toBe(
      -1,
    );
    expect(Timezone.get("America/New_York").compareTo(new TimezoneProxy("Europe/Paris"))).toBe(-1);
    expect(new TimezoneProxy("America/New_York").compareTo(Timezone.get("Europe/Paris"))).toBe(-1);
    expect(new TimezoneProxy("Europe/Paris").compareTo(new TimezoneProxy("America/New_York"))).toBe(
      1,
    );
    expect(Timezone.get("Europe/Paris").compareTo(new TimezoneProxy("America/New_York"))).toBe(1);
    expect(new TimezoneProxy("Europe/Paris").compareTo(Timezone.get("America/New_York"))).toBe(1);
  });

  it("kind", () => {
    expect(new TimezoneProxy("America/New_York")).toBeInstanceOf(Timezone);
  });

  it("marshal", () => {
    const tp = new TimezoneProxy("Europe/London");
    const tp2 = Marshal.load(Marshal.dump(tp)) as TimezoneProxy;

    expect(tp2).toBeInstanceOf(TimezoneProxy);
    expect(tp2.identifier).toBe("Europe/London");
  });

  it("inspect", () => {
    const tp = new TimezoneProxy("Europe/London");
    expect(tp.inspect()).toBe("#<TZInfo::TimezoneProxy: Europe/London>");
  });
});

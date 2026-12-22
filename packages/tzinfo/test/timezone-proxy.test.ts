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
import { assertRaises } from "./support/test-utils.js";

function assertRaisesInvalidTimezoneIdentifier(identifier: string, block: () => unknown) {
  const error = assertRaises(InvalidTimezoneIdentifier, block);
  expect(error.message).toMatch(
    new RegExp(`\\b${identifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`),
  );
}

describe("TCTimezoneProxy", () => {
  for (const encoding of ["iso 8859 1", "utf 8", "utf 16"]) {
    // BLOCKED: tzinfo-timezone-reads-the-data-source
    it.skip(`not exist with ${encoding} encoded identifier`, () => {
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
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.localToUtc(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodFor(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodForLocal(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodForUtc(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.periodsForLocal(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.transitionsUpTo(t));
      assertRaisesInvalidTimezoneIdentifier("Nothing/Special", () => proxy.utcToLocal(t));
    });

    // BLOCKED: tzinfo-timezone-reads-the-data-source
    it.skip(`valid with ${encoding} encoded identifier`, () => {});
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

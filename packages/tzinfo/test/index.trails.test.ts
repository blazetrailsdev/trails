import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { Rational } from "@blazetrails/ruby-compat";
import { InvalidTimezoneIdentifier, Timezone } from "../lib/index.js";

describe("Timezone offsets and abbreviations from the cached transition interval", () => {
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

describe("Timezone abbreviations answer tzdata's, as TZInfo does", () => {
  it("rejects an identifier Intl accepts but tzdata has no zone for", () => {
    expect(() => Timezone.get("+05:00")).toThrow(InvalidTimezoneIdentifier);
  });

  it("rejects an identifier that differs from a tzdata zone only in case", () => {
    expect(() => Timezone.get("america/new_york")).toThrow(InvalidTimezoneIdentifier);
  });
});

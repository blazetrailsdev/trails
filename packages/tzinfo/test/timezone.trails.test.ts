import { Time } from "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { Timezone } from "../lib/index.js";

class TestTimezone extends Timezone {
  constructor(private readonly _identifier: string) {
    super();
  }

  override get identifier(): string {
    return this._identifier;
  }
}

describe("TCTimezone", () => {
  it("=~ operator matches against identifier", () => {
    const tz = new TestTimezone("Europe/London");
    expect(tz.matchOperator(/^Europe\/London$/)).toBe(0);
    expect(tz.matchOperator(/\/London/)).toBe(6);
  });

  it("=~ operator returns nil when regexp does not match", () => {
    const tz = new TestTimezone("Europe/London");
    expect(tz.matchOperator(/America\/New_York/)).toBeNull();
  });

  it("offsets up to on a zone Timezone.get loads answers its data's offsets", () => {
    const offsets = Timezone.get("Europe/London").offsetsUpTo(Time.utc(2020, 1, 1));
    const abbreviations = offsets.map((offset) => offset.abbreviation);
    expect(abbreviations).toContain("GMT");
    expect(abbreviations).toContain("BST");
  });
});

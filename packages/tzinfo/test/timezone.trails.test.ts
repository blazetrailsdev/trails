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
});

import { Time } from "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { InvalidTimezoneIdentifier, TimezoneProxy } from "../lib/index.js";
import { assertRaises } from "./support/test-utils.js";

function assertRaisesInvalidTimezoneIdentifier(identifier: string, block: () => unknown) {
  const error = assertRaises(InvalidTimezoneIdentifier, block);
  expect(error.message).toMatch(
    new RegExp(`\\b${identifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`),
  );
}

describe("TimezoneProxy over an identifier with no data", () => {
  it("raises InvalidTimezoneIdentifier from every ported reader", () => {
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
});

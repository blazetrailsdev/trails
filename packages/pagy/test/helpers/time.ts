import { setZone, zone } from "@blazetrails/activesupport";
import type { TimeZone } from "@blazetrails/activesupport";
import { afterEach, beforeEach, expect } from "vitest";

import type { Time } from "../../lib/classes/calendar/unit.js";

export function local(...args: number[]): Time {
  return (zone() as TimeZone).local(...(args as [number])) as Time;
}

export function useZone(name: string, restore = "UTC"): void {
  beforeEach(() => {
    setZone(name);
  });
  afterEach(() => {
    setZone(restore);
  });
}

export function expectTime(actual: unknown, expected: Time): void {
  expect((actual as Time).compareTo(expected)).toBe(0);
}

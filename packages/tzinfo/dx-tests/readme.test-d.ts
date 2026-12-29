import { TZInfo, type Timezone } from "@blazetrails/tzinfo";
import type { Time } from "@blazetrails/date";
import { describe, expectTypeOf, it } from "vitest";

describe("Timezone", () => {
  const tz = TZInfo.Timezone.get("America/New_York");

  it("converts a time", () => {
    expectTypeOf(tz).toEqualTypeOf<Timezone>();
    expectTypeOf(tz.identifier).toEqualTypeOf<string>();
    expectTypeOf(tz.now()).toMatchTypeOf<Time>();
    expectTypeOf(tz.currentPeriod().isDst()).toEqualTypeOf<boolean>();
    expectTypeOf(TZInfo.Timezone.all()).toEqualTypeOf<Timezone[]>();
    // @ts-expect-error Ruby raises TZInfo::InvalidTimezoneIdentifier: Invalid identifier: 1
    TZInfo.Timezone.get(1);
  });
});

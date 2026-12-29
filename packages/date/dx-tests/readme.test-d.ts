import { Date, DateTime, Time } from "@blazetrails/date";
import { describe, expectTypeOf, it } from "vitest";

describe("Date", () => {
  it("answers its parts", () => {
    const date = new Date(2026, 12, 29);
    expectTypeOf(date.year).toEqualTypeOf<number | bigint>();
    expectTypeOf(date.strftime("%F")).toEqualTypeOf<string>();
    expectTypeOf(Date.isValidDate(2026, 2, 30)).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises TypeError: invalid year (not numeric)
    new Date("2026");
  });
});

describe("DateTime", () => {
  it("is a date with a time", () => {
    const datetime = new DateTime(2026, 12, 29, 10, 30);
    expectTypeOf(datetime).toMatchTypeOf<Date>();
    expectTypeOf(datetime.hour).toEqualTypeOf<number>();
  });
});

describe("Time", () => {
  it("answers its parts", () => {
    const time = Time.at(0);
    expectTypeOf(time).toEqualTypeOf<Time>();
    expectTypeOf(time.toI()).toEqualTypeOf<number>();
    expectTypeOf(time.utcOffset).toEqualTypeOf<number>();
    expectTypeOf(time.strftime("%F")).toEqualTypeOf<string>();
  });
});

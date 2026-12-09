import { describe, expect, it } from "vitest";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import "../../lib/core-ext/date-time/conversions.js";
import "../../lib/core-ext/date/conversions.js";
import "../../lib/core-ext/date/calculations.js";
import "../../lib/core-ext/date-time/calculations.js";
import { DateTime } from "@blazetrails/date";

describe("DateTime#usec on a Temporal receiver", () => {
  it("is answered by a DateTime and a Time, and not by a Date", () => {
    const datetime = Temporal.PlainDateTime.from("2005-02-21T14:30:00.123456");
    const time = datetime.toZonedDateTime("UTC");

    expect(rbObjRespondTo(datetime, "usec")).toBe(true);
    expect(rbObjRespondTo(time, "usec")).toBe(true);
    expect(rbObjRespondTo(datetime.toPlainDate(), "usec")).toBe(false);
    expect(rbFSend(datetime, "usec")).toBe(123456);
    expect(rbFSend(time, "usec")).toBe(123456);
  });
});

describe("DateTime overrides Date's calculations", () => {
  it("answers a DateTime from since, ago and noon", () => {
    const dt = DateTime.civil(2020, 1, 1, 15, 30);
    expect(dt.since(60)).toEqual(DateTime.civil(2020, 1, 1, 15, 31));
    expect(dt.ago(60)).toEqual(DateTime.civil(2020, 1, 1, 15, 29));
    expect(dt.noon()).toEqual(DateTime.civil(2020, 1, 1, 12, 0));
    expect(dt.since(60)).toBeInstanceOf(DateTime);
  });
});

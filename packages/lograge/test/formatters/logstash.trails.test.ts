import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { Lograge } from "../../lib/index.js";

describe("Lograge::Formatters::Logstash", () => {
  it("reopens Time when the formatter first loads logstash-event", () => {
    const time = Time.utc(2013, 1, 1);
    expect(time.inspect()).toEqual("2013-01-01 00:00:00 UTC");

    new Lograge.Formatters.Logstash().call({ status: 200 });
    expect(time.inspect()).toEqual('"2013-01-01T00:00:00.000Z"');
    expect(JSON.stringify({ time })).toEqual('{"time":"2013-01-01T00:00:00.000Z"}');
  });
});

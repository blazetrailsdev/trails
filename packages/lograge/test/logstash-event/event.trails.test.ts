import { describe, expect, it } from "vitest";
import { Event } from "../../lib/logstash-event/event.js";

describe("LogStash::Event", () => {
  it("does not add a tag equal to one it already has", () => {
    const event = new Event();
    event.tag(["a"]);
    event.tag(["a"]);
    expect(event.get("tags")).toEqual([["a"]]);
  });
});

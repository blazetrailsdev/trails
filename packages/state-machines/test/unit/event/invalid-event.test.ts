import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { InvalidEvent } from "@blazetrails/state-machines/error";

describe("InvalidEventTest", () => {
  let object: any;
  let invalidEvent: any;

  beforeEach(() => {
    object = {};
    invalidEvent = new InvalidEvent(object, "invalid");
  });

  it("should have an object", () => {
    expect(invalidEvent.object).toEqualRuby(object);
  });

  it("should have an event", () => {
    expect(invalidEvent.event).toEqual("invalid");
  });

  it("should generate a message", () => {
    expect(invalidEvent.message).toEqual(":invalid is an unknown state machine event");
  });
});

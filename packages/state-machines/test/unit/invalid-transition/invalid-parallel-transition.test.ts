import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { InvalidParallelTransition } from "@blazetrails/state-machines/error";

describe("InvalidParallelTransitionTest", () => {
  let object: any;
  let events: any;
  let invalidTransition: any;

  beforeEach(() => {
    object = {};
    events = ["ignite", "disable_alarm"];
    invalidTransition = new InvalidParallelTransition(object, events);
  });

  it("should have an object", () => {
    expect(invalidTransition.object).toEqualRuby(object);
  });

  it("should have no reasons for an object without machines", () => {
    expect(invalidTransition.reasons).toBeEmpty();
  });

  it("should have events", () => {
    expect(invalidTransition.events).toEqualRuby(events);
  });
});

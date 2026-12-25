import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { Event } from "@blazetrails/state-machines/event";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("EventTransitionsTest", () => {
  let machine: any;
  let event: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.events.append((event = new Event(machine, "ignite")));
  });

  it("should not raise exception if implicit option specified", () => {
    event.transition({ invalid: "valid" });
  });

  it("should not allow on option", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      event.transition({}, { on: "ignite" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :on. Valid keys are: :if, :unless, :ifState, :unlessState, :ifAllStates, :unlessAllStates, :ifAnyState, :unlessAnyState",
    );
  });

  it("should automatically set on option", () => {
    const branch: any = event.transition({ to: "idling" });
    expect(branch.eventRequirement).toBeInstanceOf(WhitelistMatcher);
    expect(branch.eventRequirement.values).toEqual(["ignite"]);
  });

  it("should not allow except on option", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      event.transition({}, { exceptOn: "ignite" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :exceptOn. Valid keys are: :if, :unless, :ifState, :unlessState, :ifAllStates, :unlessAllStates, :ifAnyState, :unlessAnyState",
    );
  });

  it("should allow transitioning without a to state", () => {
    event.transition({ from: "parked" });
  });

  it("should allow transitioning without a from state", () => {
    event.transition({ to: "idling" });
  });

  it("should allow except from option", () => {
    event.transition({ exceptFrom: "idling" });
  });

  it("should allow except to option", () => {
    event.transition({ exceptTo: "idling" });
  });

  it("should allow transitioning from a single state", () => {
    expect(event.transition({ parked: "idling" })).toBeTruthy();
  });

  it("should allow transitioning from multiple states", () => {
    expect(event.transition({ from: ["parked", "idling"], to: "idling" })).toBeTruthy();
  });

  it("should allow transitions to multiple states", () => {
    expect(event.transition({ parked: ["parked", "idling"] })).toBeTruthy();
  });

  it("should have transitions", () => {
    const branch: any = event.transition({ to: "idling" });
    expect(event.branches).toEqualRuby([branch]);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { AllMatcher, BlacklistMatcher } from "@blazetrails/state-machines/matcher";
import { Event } from "@blazetrails/state-machines/event";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineWithEventMatchersTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
  });

  it("should empty array for all matcher", () => {
    expect(machine.event(AllMatcher.instance())).toHaveLength(0);
  });

  it("should return referenced events for blacklist matcher", () => {
    expect(machine.event(new BlacklistMatcher(["park"]))).toBeInstanceOf(Event);
  });

  it("should not allow configurations", async () => {
    const expectedMessage: any = `Cannot configure states when using matchers (using {:humanName=>"Parked"})`;
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.state(new BlacklistMatcher(["parked"]), { humanName: "Parked" });
    });
    expect(exception.message).toEqualRuby(expectedMessage);
  });

  it("should track referenced events", () => {
    machine.event(new BlacklistMatcher(["park"]));
    expect(machine.events.map((event: any) => event.name)).toEqual(["park"]);
  });

  it("should eval context for matching events", () => {
    const contextsRun: any = [];
    machine.event(new BlacklistMatcher(["park"]), (event: any) => contextsRun.push(event.name));
    machine.event("park");
    expect(contextsRun).toHaveLength(0);
    machine.event("ignite");
    expect(contextsRun).toEqual(["ignite"]);
    machine.event("shift_up", "shift_down");
    expect(contextsRun).toEqual(["ignite", "shift_up", "shift_down"]);
  });
});

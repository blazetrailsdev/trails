import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { AllMatcher, BlacklistMatcher } from "@blazetrails/state-machines/matcher";
import { State } from "@blazetrails/state-machines/state";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineWithStateMatchersTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
  });

  it("should empty array for all matcher", () => {
    expect(machine.state(AllMatcher.instance())).toHaveLength(0);
  });

  it("should return referenced states for blacklist matcher", () => {
    expect(machine.state(new BlacklistMatcher(["parked"]))).toBeInstanceOf(State);
  });

  it("should not allow configurations", async () => {
    const expectedMessage: any = `Cannot configure states when using matchers (using {:humanName=>"Parked"})`;
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.state(new BlacklistMatcher(["parked"]), { humanName: "Parked" });
    });
    expect(exception.message).toEqualRuby(expectedMessage);
  });

  it("should track referenced states", () => {
    machine.state(new BlacklistMatcher(["parked"]));
    expect(machine.states.map((state: any) => state.name)).toEqual([null, "parked"]);
  });

  it("should eval context for matching states", () => {
    const contextsRun: any = [];
    machine.event(new BlacklistMatcher(["parked"]), (event: any) => contextsRun.push(event.name));
    machine.event("parked");
    expect(contextsRun).toHaveLength(0);
    machine.event("idling");
    expect(contextsRun).toEqual(["idling"]);
    machine.event("first_gear", "second_gear");
    expect(contextsRun).toEqual(["idling", "first_gear", "second_gear"]);
  });
});

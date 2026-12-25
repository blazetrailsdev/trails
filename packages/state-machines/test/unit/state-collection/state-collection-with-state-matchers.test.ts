import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";

describe("StateCollectionWithStateMatchersTest", () => {
  let klass: any;
  let machine: any;
  let states: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    states = new StateCollection(machine);
    states.append(
      (state = new State(machine, "parked", { if: (value: any) => !(value === null) })),
    );
    machine.states.concat(states);
    object = new klass();
    object.state = 1;
  });

  it("should match if value matches", () => {
    expect(states.matches(object, "parked")).toBeTruthy();
  });

  it("should not match if value does not match", () => {
    object.state = null;
    expect(states.matches(object, "parked")).toBeFalsy();
  });

  it("should find state for object if value is known", () => {
    expect(states.match(object)).toEqualRuby(state);
  });
});

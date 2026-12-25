import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";

describe("StateCollectionWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let states: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "vehicle" });
    states = new StateCollection(machine);
    states.append((state = new State(machine, "parked")));
    machine.states.concat(states);
  });

  it("should index by name", () => {
    expect(states.get("parked", "name")).toEqualRuby(state);
  });

  it("should index by qualified name", () => {
    expect(states.get("vehicle_parked", "qualifiedName")).toEqualRuby(state);
  });
});

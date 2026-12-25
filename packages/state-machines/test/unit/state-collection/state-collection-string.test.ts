import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";

describe("StateCollectionStringTest", () => {
  let klass: any;
  let machine: any;
  let states: any;
  let parked: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    states = new StateCollection(machine);
    states.append(new State(machine, null));
    states.append((parked = new State(machine, "parked")));
    machine.states.concat(states);
    new klass();
  });

  it("should index by name", () => {
    expect(states.get("parked", "name")).toEqualRuby(parked);
  });

  it("should index by name by default", () => {
    expect(states.get("parked")).toEqualRuby(parked);
  });

  it("should index by symbol name", () => {
    expect(states.get("parked")).toEqualRuby(parked);
  });

  it("should index by qualified name", () => {
    expect(states.get("parked", "qualifiedName")).toEqualRuby(parked);
  });

  it("should index by symbol qualified name", () => {
    expect(states.get("parked", "qualifiedName")).toEqualRuby(parked);
  });
});

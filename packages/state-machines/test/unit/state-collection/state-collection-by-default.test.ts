import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { StateCollection } from "@blazetrails/state-machines/state-collection";

describe("StateCollectionByDefaultTest", () => {
  let machine: any;
  let states: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    states = new StateCollection(machine);
  });

  it("should not have any nodes", () => {
    expect(states.length).toEqual(0);
  });

  it("should have a machine", () => {
    expect(states.machine).toEqualRuby(machine);
  });

  it("should be empty by priority", () => {
    expect(states.byPriority()).toHaveLength(0);
  });
});

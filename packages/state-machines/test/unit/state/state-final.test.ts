import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";

describe("StateFinalTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked")));
  });

  it("should be final without input transitions", () => {
    expect(state.isFinal()).toBeTruthy();
  });

  it("should be final with input transitions", () => {
    machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    expect(state.isFinal()).toBeTruthy();
  });

  it("should be final with loopback", () => {
    machine.event("ignite", (event: any) => event.transition({ parked: event.same }));
    expect(state.isFinal()).toBeTruthy();
  });
});

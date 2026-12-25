import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";

describe("StateNotFinalTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked")));
  });

  it("should not be final with outgoing whitelist transitions", () => {
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    expect(state.isFinal()).toBeFalsy();
  });

  it("should not be final with outgoing all transitions", () => {
    machine.event("ignite", (event: any) => event.transition({ from: event.all, to: "idling" }));
    expect(state.isFinal()).toBeFalsy();
  });

  it("should not be final with outgoing blacklist transitions", () => {
    machine.event("ignite", (event: any) =>
      event.transition({ from: event.all.except("first_gear"), to: "idling" }),
    );
    expect(state.isFinal()).toBeFalsy();
  });
});

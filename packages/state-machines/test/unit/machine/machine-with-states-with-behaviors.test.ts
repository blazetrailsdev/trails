import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithStatesWithBehaviorsTest", () => {
  let klass: any;
  let machine: any;
  let parked: any;
  let idling: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    [parked, idling] = machine.state("parked", "idling", (state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
  });

  it("should define behaviors for each state", () => {
    expect(parked.contextMethods.speed).not.toBeNull();
    expect(idling.contextMethods.speed).not.toBeNull();
  });

  it("should define different behaviors for each state", () => {
    expect(idling.contextMethods.speed).not.toEqualRuby(parked.contextMethods.speed);
  });
});

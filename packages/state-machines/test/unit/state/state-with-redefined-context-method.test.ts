import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";
import { rbObjId } from "@blazetrails/ruby-compat/object";

describe("StateWithRedefinedContextMethodTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let oldContext: any;
  let oldSpeedMethod: any;
  let currentContext: any;
  let currentSpeedMethod: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "on")));
    let localOldContext: any = null;
    let localOldSpeedMethod: any = null;
    state.context((state: any) => {
      localOldContext = state;
      state.defineMethod("speed", function (this: any) {
        return 0;
      });
      localOldSpeedMethod = state.table.speed;
    });
    oldContext = localOldContext;
    oldSpeedMethod = localOldSpeedMethod;
    let localCurrentContext: any = null;
    let localCurrentSpeedMethod: any = null;
    state.context((state: any) => {
      localCurrentContext = state;
      state.defineMethod("speed", function (this: any) {
        return "green";
      });
      localCurrentSpeedMethod = state.table.speed;
    });
    currentContext = localCurrentContext;
    currentSpeedMethod = localCurrentSpeedMethod;
  });

  it("should track latest defined method", () => {
    expect(state.contextMethods[`__state_on_speed_${rbObjId(currentContext)}__`]).toEqualRuby(
      currentSpeedMethod,
    );
  });

  it("should have the same context", () => {
    expect(oldContext).toEqualRuby(currentContext);
  });
});

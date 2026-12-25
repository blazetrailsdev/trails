import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithExistingContextMethodTest", () => {
  let klass: any;
  let originalSpeedMethod: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      speed() {
        return 60;
      }
    };
    originalSpeedMethod = klass.prototype.speed;
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "idling")));
    state.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
  });

  it("should not override method", () => {
    expect(klass.prototype.speed).toBe(originalSpeedMethod);
  });
});

import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { assertRaises } from "../../support/assertions.js";
import { assertSmState, assertSmSyncExecution } from "@blazetrails/state-machines/test-helper";

describe("StateAssertionsTest", () => {
  class Tank {
    [key: string]: any;
    declare state: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: null }, (machine: any) => {
        machine.state("", null);
        machine.event("fill", (event: any) => event.transition({ from: null, to: "" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Rover {
    [key: string]: any;
    declare state: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "parked" }, (machine: any) =>
        machine.event("ignite", (event: any) => event.transition({ from: "parked", to: "idling" })),
      );
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let tank: any;
  async function assertAssertionFails(pattern: any, block: any) {
    const error: any = await assertRaises(chai.AssertionError, () => block());
    expect(error.message).toMatch(pattern);
  }

  beforeEach(() => {
    tank = new Tank();
  });

  it("state passes for the nil state", () => {
    assertSmState(tank, null);
  });

  it("state fails for blank when nil", async () => {
    await assertAssertionFails(/to be :"", but was nil/, () => assertSmState(tank, ""));
  });

  it("state fails for nil when blank", async () => {
    await tank.fill();
    assertSmState(tank, "");
    await assertAssertionFails(/to be nil, but was :""/, () => assertSmState(tank, null));
  });

  it("state treats string and symbol names alike", () => {
    const rover: any = new Rover();
    assertSmState(rover, "parked");
    assertSmState(rover, "parked");
  });

  it("sync execution distinguishes nil from blank", async () => {
    await assertSmSyncExecution(tank, "fill", "");
  });

  it("sync execution fails for nil when blank", async () => {
    await assertAssertionFails(/but got ''/, () => assertSmSyncExecution(new Tank(), "fill", null));
  });
});

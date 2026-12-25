import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { assertRaises } from "../../support/assertions.js";
import { assertSmPossibleTransitions } from "@blazetrails/state-machines/test-helper";
import { IndexError } from "@blazetrails/ruby-compat/index-error";

describe("PossibleTransitionsAssertionsTest", () => {
  class Rocket {
    [key: string]: any;
    fuelled: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "grounded" }, (machine: any) => {
        machine.event("launch", (event: any) => {
          event.transition({ grounded: "flying" }, { if: "fuelled" });
          event.transition({ grounded: "scrubbed" });
        });
        machine.event("land", (event: any) => event.transition({ flying: "grounded" }));
        machine.event("hold", (event: any) =>
          event.transition({ from: event.all.except("flying"), to: event.same }),
        );
        machine.event("scrub", (event: any) =>
          event.transition({ from: event.all.except(["grounded", "scrubbed"]), to: "scrubbed" }),
        );
        machine.event("reset", (event: any) => event.transition({ scrubbed: null }));
        machine.event("refuel", (event: any) => event.transition({ from: null, to: "grounded" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let machine: any;
  async function assertAssertionFails(pattern: any, block: any) {
    const error: any = await assertRaises(chai.AssertionError, () => block());
    expect(error.message).toMatch(pattern);
  }

  beforeEach(() => {
    machine = (Rocket as any).stateMachine();
  });

  it("collects every branch ignoring guards and order", () => {
    assertSmPossibleTransitions(machine, {
      from: "grounded",
      expectedToStates: ["grounded", "scrubbed", "flying"],
    });
  });

  it("does not count branches that only lead to the state", () => {
    assertSmPossibleTransitions(machine, {
      from: "flying",
      expectedToStates: ["grounded", "scrubbed"],
    });
  });

  it("includes transitions into the nil state", () => {
    assertSmPossibleTransitions(machine, {
      from: "scrubbed",
      expectedToStates: ["scrubbed", null],
    });
  });

  it("works from the nil state", () => {
    assertSmPossibleTransitions(machine, {
      from: null,
      expectedToStates: [null, "grounded", "scrubbed"],
    });
  });

  it("accepts string names", () => {
    assertSmPossibleTransitions(machine, {
      from: "flying",
      expectedToStates: ["scrubbed", "grounded"],
    });
  });

  it("fails on a missing target", async () => {
    await assertAssertionFails(
      /from :flying to \[:grounded\] but got \[:grounded, :scrubbed\]/,
      () =>
        assertSmPossibleTransitions(machine, { from: "flying", expectedToStates: ["grounded"] }),
    );
  });

  it("fails on an unreachable target", async () => {
    await assertAssertionFails(/but got/, () =>
      assertSmPossibleTransitions(machine, {
        from: "scrubbed",
        expectedToStates: ["scrubbed", "grounded"],
      }),
    );
  });

  it("raises on an unknown source state", () => {
    expect(() => {
      assertSmPossibleTransitions(machine, { from: "orbiting", expectedToStates: [] });
    }).toThrow(IndexError);
  });

  it("raises on an unknown target state", () => {
    expect(() => {
      assertSmPossibleTransitions(machine, { from: "flying", expectedToStates: ["orbiting"] });
    }).toThrow(IndexError);
  });
});

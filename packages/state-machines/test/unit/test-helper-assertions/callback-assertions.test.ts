import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { assertRaises } from "../../support/assertions.js";
import {
  assertAfterTransition,
  assertBeforeTransition,
} from "@blazetrails/state-machines/test-helper";
import { IndexError } from "@blazetrails/ruby-compat/index-error";

describe("CallbackAssertionsTest", () => {
  const GUARD = () => true;
  class Probe {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "parked" }, (machine: any) => {
        machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
        machine.event("crash", (event: any) => event.transition({ idling: "parked" }));
        machine.event("wait", (event: any) =>
          event.transition({ from: event.all, to: event.same }),
        );
        machine.state(null);
        machine.beforeTransition({ from: machine.any, to: "idling", do: "warmUp" });
        machine.beforeTransition({
          from: machine.all.except("parked"),
          to: "parked",
          do: "coolDown",
        });
        machine.beforeTransition({ from: machine.all, to: machine.same, do: "idleAgain" });
        machine.beforeTransition({ on: machine.all.except("crash"), do: "logCalm" });
        machine.afterTransition({ to: "parked", do: (_probe: any) => {} });
        machine.afterTransition({ on: "ignite", do: "beep", if: GUARD });
        machine.afterTransition({
          on: "ignite",
          do: "honk",
          if: ["isSober", "isAwake"],
          unless: "isRaining",
        });
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let machine: any;
  async function assertAssertionFails(
    block: any,
    pattern: any = /to be defined, but it was not found/,
  ) {
    const error: any = await assertRaises(chai.AssertionError, () => block());
    expect(error.message).toMatch(pattern);
  }

  beforeEach(() => {
    machine = (Probe as any).stateMachine();
  });

  it("all source matches any state", () => {
    assertBeforeTransition(machine, { from: "parked", to: "idling", do: "warmUp" });
  });

  it("excluded source does not match", async () => {
    assertBeforeTransition(machine, { from: "idling", to: "parked", do: "coolDown" });
    await assertAssertionFails(() =>
      assertBeforeTransition(machine, { from: "parked", do: "coolDown" }),
    );
  });

  it("loopback matches the state it left", () => {
    assertBeforeTransition(machine, { from: "idling", to: "idling", do: "idleAgain" });
    assertBeforeTransition(machine, { to: "parked", do: "idleAgain" });
  });

  it("loopback does not match another state", async () => {
    await assertAssertionFails(() =>
      assertBeforeTransition(machine, { from: "parked", to: "idling", do: "idleAgain" }),
    );
  });

  it("excluded event does not match", async () => {
    assertBeforeTransition(machine, { on: "ignite", do: "logCalm" });
    await assertAssertionFails(() =>
      assertBeforeTransition(machine, { on: "crash", do: "logCalm" }),
    );
  });

  it("nil state is an expectation", async () => {
    await assertAssertionFails(
      () => assertBeforeTransition(machine, { to: null, do: "warmUp" }),
      /to: nil/,
    );
  });

  it("a lambda callback does not match a method name", async () => {
    await assertAssertionFails(() => assertAfterTransition(machine, { to: "parked", do: "tow" }));
  });

  it("method names match as string or symbol", () => {
    assertAfterTransition(machine, { on: "ignite", do: "beep" });
  });

  it("a lambda condition does not match a method name", async () => {
    await assertAssertionFails(() =>
      assertAfterTransition(machine, { on: "ignite", do: "beep", if: "isSober" }),
    );
  });

  it("a lambda condition matches itself", () => {
    assertAfterTransition(machine, { on: "ignite", do: "beep", if: GUARD });
  });

  it("array conditions match each member", () => {
    assertAfterTransition(machine, { on: "ignite", do: "honk", if: "isAwake" });
    assertAfterTransition(machine, {
      on: "ignite",
      do: "honk",
      if: ["isSober", "isAwake"],
      unless: "isRaining",
    });
  });

  it("array conditions do not match an absent member", async () => {
    await assertAssertionFails(() =>
      assertAfterTransition(machine, { on: "ignite", do: "honk", if: "isHungry" }),
    );
  });
});

describe("CallbackAssertionsNameResolutionTest", () => {
  class Mover {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "parked" }, (machine: any) => {
        machine.event("go", (event: any) => event.transition({ parked: "moving" }));
        machine.event("halt", (event: any) => event.transition({ moving: "parked" }));
        machine.beforeTransition({ from: machine.all.except("parked"), to: "moving", do: "audit" });
        machine.beforeTransition({ parked: "moving", on: "go", do: "log" });
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let machine: any;

  beforeEach(() => {
    machine = (Mover as any).stateMachine();
  });

  it("string state names resolve before a blacklist", async () => {
    const error: any = await assertRaises(chai.AssertionError, () => {
      assertBeforeTransition(machine, { from: "parked", to: "moving", do: "audit" });
    });
    expect(error.message).toMatch(/from: :parked/);
  });

  it("string names resolve before a whitelist", () => {
    assertBeforeTransition(machine, { from: "parked", to: "moving", on: "go", do: "log" });
  });

  it("unknown state raises", () => {
    expect(() => {
      assertBeforeTransition(machine, { from: "flying", do: "log" });
    }).toThrow(IndexError);
  });

  it("unknown event raises", () => {
    expect(() => {
      assertBeforeTransition(machine, { on: "fly", do: "log" });
    }).toThrow(IndexError);
  });
});

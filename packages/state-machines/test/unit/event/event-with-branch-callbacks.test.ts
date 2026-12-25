import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { Callback } from "@blazetrails/state-machines/callback";
import { newClass } from "../../support/new-class.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";
import {
  assertAfterTransition,
  assertBeforeTransition,
} from "@blazetrails/state-machines/test-helper";

describe("EventWithBranchCallbacksTest", () => {
  class Vehicle {
    [key: string]: any;
    fuelled: any = null;
    saveResult: any = null;
    haltIn: any = null;
    log: any = null;
    static {
      extend(this, MacroMethods);
      for (const name of [
        "machineBefore",
        "machineAfter",
        "machineFailure",
        "branchBefore",
        "branchAfter",
        "otherAfter",
      ]) {
        rbModDefineMethod(this, name, function (this: any) {
          this.log.push(name);
          if (this.haltIn === name) {
            kernelThrow(":halt");
          }
        });
      }
      (this as any).stateMachine({ initial: "parked", action: "save" }, (machine: any) => {
        machine.beforeTransition("machineBefore");
        machine.aroundTransition("machineAround");
        machine.afterTransition("machineAfter");
        machine.afterFailure("machineFailure");
        machine.event("ignite", (event: any) => {
          event.transition({ parked: "idling" }, { unless: "fuelled", after: "otherAfter" });
          event.transition(
            { parked: "idling" },
            { before: "branchBefore", around: "branchAround", after: "branchAfter" },
          );
        });
      });
    }
    constructor() {
      this.log = [];
      this.fuelled = true;
      this.saveResult = true;
      this.initializeStateMachines?.();
    }
    save() {
      this.log.push("save");
      return this.saveResult;
    }
    async machineAround(..._args: any[]) {
      const block = typeof _args.at(-1) === "function" ? _args.pop() : undefined;
      this.log.push("machineAroundIn");
      await block();
      return this.log.push("machineAroundOut");
    }
    async branchAround(..._args: any[]) {
      const block = typeof _args.at(-1) === "function" ? _args.pop() : undefined;
      this.log.push("branchAroundIn");
      if (!(this.haltIn === "branchAround")) {
        await block();
      }
      return this.log.push("branchAroundOut");
    }
  }
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should wrap branch callbacks closest to the change", async () => {
    expect(await vehicle.ignite()).toBeTruthy();
    expect(vehicle.log).toEqual([
      "machineBefore",
      "machineAroundIn",
      "branchBefore",
      "branchAroundIn",
      "save",
      "branchAroundOut",
      "machineAroundOut",
      "branchAfter",
      "machineAfter",
    ]);
  });

  it("should run only the selected branch", async () => {
    vehicle.fuelled = false;
    await vehicle.ignite();
    expect(vehicle.log).toContainEqual("otherAfter");
    expect(vehicle.log).not.toContainEqual("branchBefore");
  });

  it("should not run branch afters when the action fails", async () => {
    vehicle.saveResult = false;
    expect(await vehicle.ignite()).toBeFalsy();
    expect(vehicle.log).not.toContainEqual("branchAfter");
    expect(vehicle.log.at(-1)).toEqual("machineFailure");
  });

  it("should halt from a branch before", async () => {
    vehicle.haltIn = "branchBefore";
    expect(await vehicle.ignite()).toBeFalsy();
    expect(vehicle.state).toEqual("parked");
    expect(vehicle.log).not.toContainEqual("save");
  });

  it("should record the halt as the refusal", async () => {
    vehicle.haltIn = "branchBefore";
    await vehicle.ignite();
    expect(vehicle.igniteRefusal).toEqual("halted");
  });

  it("should halt from a branch around that does not yield", async () => {
    vehicle.haltIn = "branchAround";
    expect(await vehicle.ignite()).toBeFalsy();
    expect(vehicle.state).toEqual("parked");
    expect(vehicle.log).not.toContainEqual("save");
  });

  it("should stop the after chain when a branch after halts", async () => {
    vehicle.haltIn = "branchAfter";
    expect(await vehicle.ignite()).toBeTruthy();
    expect(vehicle.state).toEqual("idling");
    expect(vehicle.log).not.toContainEqual("machineAfter");
  });
});

describe("EventWithBranchCallbackFormsTest", () => {
  function define(block: any) {
    const klass: any = class {
      [key: string]: any;
      log: any = null;
      static {
        extend(this, MacroMethods);
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    new Machine(klass, { initial: "parked" }, block);
    return klass;
  }
  function branch(klass: any, event: any = "ignite") {
    return klass.stateMachine().events.get(event).branches[0];
  }

  it("should expose callbacks on the branch in given order", () => {
    const audit: any = (_vehicle: any) => {};
    const klass: any = define((machine: any) =>
      machine.event("ignite", (event: any) =>
        event.transition({ parked: "idling" }, { after: ["logIt", audit], before: "check" }),
      ),
    );
    const callbacks: any = branch(klass).callbacks;
    expect(Object.isFrozen(callbacks)).toBeTruthy();
    expect(callbacks.map((it: any) => it.type)).toEqual(["after", "before"]);
    expect(callbacks.map((it: any) => it.callables)).toEqualRuby([["logIt", audit], ["check"]]);
  });

  it("should accept explicit from and to", () => {
    const klass: any = define((machine: any) =>
      machine.event("ignite", (event: any) =>
        event.transition({ from: "parked", to: "idling" }, { after: "logIt" }),
      ),
    );
    expect(branch(klass).callbacks.map((it: any) => it.type)).toEqual(["after"]);
    expect(klass.stateMachine().states.map((it: any) => it.name)).toEqual(["parked", "idling"]);
  });

  it("should have no callbacks without them", () => {
    const klass: any = define((machine: any) =>
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
    );
    expect(branch(klass).callbacks).toHaveLength(0);
  });

  it("should run a method object", async () => {
    const klass: any = define((machine: any) =>
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
    );
    const log: any = [];
    const callback: any = rbObjMethod({ append: (object: any) => log.push(object) }, "append");
    klass
      .stateMachine()
      .event("park", (event: any) => event.transition({ idling: "parked" }, { after: callback }));
    const vehicle: any = new klass();
    await vehicle.ignite();
    await vehicle.park();
    expect(log).toEqualRuby([vehicle]);
  });

  it("should bind procs to the object", async () => {
    try {
      Callback.bindToObject = true;
      const klass: any = define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition(
            { parked: "idling" },
            {
              after: function (this: any) {
                this.log = "bound";
              },
            },
          ),
        ),
      );
      const vehicle: any = new klass();
      await vehicle.ignite();
      expect(vehicle.log).toEqual("bound");
    } finally {
      Callback.bindToObject = false;
    }
  });

  it("should use the machine terminator", async () => {
    const machineClass: any = class extends Machine {
      // @ts-expect-error invalid on purpose
      callbackTerminator() {
        return (result: any) => result === false;
      }
    };
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
      }
      constructor() {
        this.initializeStateMachines?.();
      }
      deny() {
        return false;
      }
    };
    new machineClass(klass, { initial: "parked" }, (machine: any) =>
      machine.event("ignite", (event: any) =>
        event.transition({ parked: "idling" }, { before: "deny" }),
      ),
    );
    const vehicle: any = new klass();
    expect(await vehicle.ignite()).toBeFalsy();
    expect(vehicle.state).toEqual("parked");
  });
});

describe("EventWithReservedTransitionKeysTest", () => {
  function define(block: any) {
    return new Machine(newClass(), { initial: "parked" }, block);
  }

  it("should refuse do", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ parked: "idling" }, { do: "logIt" }),
        ));
    });
    expect(error.message).toEqual("transition does not take do:; use after: (or before:/around:)");
  });

  it("should not create states from do", () => {
    expect(() => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ parked: "idling" }, { do: "logIt" }),
        ));
    }).toThrow(ArgumentError);
  });

  it("should explain a state named after", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) => event.transition({ after: "parked" })));
    });
    expect(error.message).toEqual(
      `after: is reserved in transition for a branch callback; to transition from a state named :after, write \`transition from: :after, to: :parked\``,
    );
  });

  it("should explain callbacks with only guards", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ after: "finish", if: "isOkay" }),
        ));
    });
    expect(error.message).toMatch(/write `transition from: :after, to: :finish`/);
  });

  it("should read a callback naming a state as a callback", () => {
    const machine: any = define((machine: any) => {
      machine.state("audit");
      machine.event("ignite", (event: any) =>
        event.transition({ from: "parked", to: "idling" }, { after: "audit" }),
      );
    });
    expect(
      machine.events.get("ignite").branches[0].callbacks.map((it: any) => it.callables),
    ).toEqual([["audit"]]);
  });

  it("should not depend on state declaration order", () => {
    const machine: any = define((machine: any) => {
      machine.event("ignite", (event: any) =>
        event.transition({ parked: "idling" }, { after: "audit" }),
      );
      machine.state("audit");
    });
    expect(
      machine.events.get("ignite").branches[0].callbacks.map((it: any) => it.callables),
    ).toEqual([["audit"]]);
  });

  it("should refuse a state matcher as callback", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ parked: "idling" }, { around: event.same }),
        ));
    });
    expect(error.message).toMatch(/around: takes method names/);
  });

  it("should refuse an empty callback list", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ parked: "idling" }, { after: [] }),
        ));
    });
    expect(error.message).toEqual("after: needs at least one method name, Proc or Method");
  });

  it("should refuse other values", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      define((machine: any) =>
        machine.event("ignite", (event: any) =>
          event.transition({ parked: "idling" }, { after: 42 }),
        ));
    });
    expect(error.message).toEqual(
      "after: takes method names (Symbol/String), Procs or Methods, not 42",
    );
  });

  it("should allow a state named after through from and to", () => {
    const machine: any = define((machine: any) =>
      machine.event("ignite", (event: any) => event.transition({ from: "after", to: "parked" })),
    );
    expect(machine.states.map((it: any) => it.name)).toEqual(["after", "parked"]);
  });
});

describe("EventWithBranchCallbackAssertionsTest", () => {
  let machine: any;

  beforeEach(() => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) =>
          machine.event("ignite", (event: any) =>
            event.transition(
              { parked: "idling" },
              { if: "isFuelled", before: "check", around: "wrap", after: "logIt" },
            ),
          ),
        );
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = klass.stateMachine();
  });

  it("should see a branch before", () => {
    assertBeforeTransition(machine, {
      on: "ignite",
      from: "parked",
      to: "idling",
      do: "check",
      if: "isFuelled",
    });
  });

  it("should see a branch around as before", () => {
    assertBeforeTransition(machine, { on: "ignite", do: "wrap" });
  });

  it("should see a branch after", () => {
    assertAfterTransition(machine, { from: "parked", do: "logIt" });
  });

  it("should match against the branch", () => {
    expect(() => {
      assertAfterTransition(machine, { from: "idling", do: "logIt" });
    }).toThrow(chai.AssertionError);
  });

  it("should keep types apart", () => {
    expect(() => {
      assertAfterTransition(machine, { on: "ignite", do: "check" });
    }).toThrow(chai.AssertionError);
  });
});

describe("StateContextWithBranchCallbacksTest", () => {
  let klass: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      log: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) =>
          machine.state("parked", (state: any) =>
            state.transition(
              { to: "idling" },
              { on: "ignite", before: "check", after: "logIgnition" },
            ),
          ),
        );
      }
      constructor() {
        this.log = [];
        this.initializeStateMachines?.();
      }
      logIgnition() {
        return this.log.push("ignition");
      }
      check() {
        return this.log.push("check");
      }
    };
  });

  it("should run them for the state transition", async () => {
    const vehicle: any = new klass();
    await vehicle.ignite();
    expect(vehicle.log).toEqual(["check", "ignition"]);
  });

  it("should keep them on the branch", () => {
    const branch: any = klass.stateMachine().events.get("ignite").branches[0];
    expect(branch.callbacks.map((it: any) => it.type)).toEqual(["before", "after"]);
  });

  it("should explain do", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      void class {
        [key: string]: any;
        static {
          extend(this, MacroMethods);
          (this as any).stateMachine({ initial: "parked" }, (machine: any) =>
            machine.state("parked", (state: any) =>
              state.transition({ to: "idling" }, { on: "ignite", do: "log" }),
            ),
          );
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
    });
    expect(error.message).toEqual("transition does not take do:; use after: (or before:/around:)");
  });
});

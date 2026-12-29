import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { AASM, StateMachineStore, type AASMBlock, type AASMClass } from "../../lib/aasm.js";
import { names } from "../support/names.js";
import "../test-helper.js";

function machineClass(block: AASMBlock) {
  return class Machine {
    declare static aasm: AASMClass["aasm"];
    declare aasm: AASM["aasm"];

    static {
      include(this, AASM);
      this.aasm(block);
    }
  };
}

describe("StateMachineStore", () => {
  const parent = () =>
    machineClass((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: ["warmUp"] });
      aasm.event("run", { before: ["check"] }, (event) => {
        event.transitions({ from: "sleeping", to: "running" });
      });
      aasm.beforeAllEvents("log");
    });

  it("gives a subclass a machine of its own", () => {
    const Parent = parent();
    class Child extends Parent {
      static {
        this.aasm((aasm) => {
          aasm.state("cleaning");
          aasm.event("clean", (event) => event.transitions({ from: "running", to: "cleaning" }));
          aasm.beforeAllEvents("logChild");
        });
      }
    }
    const machine = Parent.aasm().stateMachine;
    const child = Child.aasm().stateMachine;

    expect(names(Parent.aasm().states)).toEqual(["sleeping", "running"]);
    expect(names(Child.aasm().states)).toEqual(["sleeping", "running", "cleaning"]);
    expect(Object.keys(machine.events)).toEqual(["run"]);
    expect(Object.keys(child.events)).toEqual(["run", "clean"]);
    expect(child.config).toBe(machine.config);
    expect(machine.globalCallbacks).toEqual({ beforeAllEvents: ["log", "logChild"] });
    expect(child.globalCallbacks).toEqual({ beforeAllEvents: ["log", "logChild"] });
  });

  it("copies the options of the states and events it clones", () => {
    const Parent = parent();
    class Child extends Parent {}
    const own = (klass: AASMClass) => {
      const { states, events } = StateMachineStore.fetch(klass, true).machine("default")!;
      return [states[1].options.beforeEnter, events["run"].options.before] as string[][];
    };
    for (const callbacks of own(Child)) callbacks.push("childOnly");
    expect(own(Parent)).toEqual([["warmUp"], ["check"]]);
    expect(own(Child)).toEqual([
      ["warmUp", "childOnly"],
      ["check", "childOnly"],
    ]);
  });

  it("keeps two classes of one name apart", () => {
    const First = machineClass((aasm) => aasm.state("sleeping"));
    const Second = machineClass((aasm) => aasm.state("running"));
    expect(First.name).toBe(Second.name);
    expect(names(First.aasm().states)).toEqual(["sleeping"]);
    expect(names(Second.aasm().states)).toEqual(["running"]);
  });

  it("holds each class weakly, so a reloaded class can be collected", () => {
    expect(StateMachineStore.stores).toBeInstanceOf(WeakMap);
  });

  it("copies the parent's machine as it stands when a plain subclass is first asked for it", () => {
    const Parent = parent();
    class Child extends Parent {}
    Parent.aasm((aasm) => aasm.state("early"));
    expect(names(Child.aasm().states)).toContain("early");
    Parent.aasm((aasm) => aasm.state("late"));
    expect(names(Child.aasm().states)).not.toContain("late");
  });
});

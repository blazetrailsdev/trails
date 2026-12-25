import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("StateCollectionWithNilAndBlankStatesTest", () => {
  function define(block: any) {
    const klass: any = class {
      [key: string]: any;
      state: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const machine: any = new Machine(klass, { initial: null }, block);
    return [klass, machine];
  }

  it("should define both when blank comes first", () => {
    const [_, machine]: any = define((machine: any) => machine.state("", null));
    expect(machine.states.map((it: any) => it.name)).toEqual(["", null]);
    expect(machine.states.get(null).value()).toBeNull();
    expect(machine.states.get("").value()).toEqual("");
  });

  it("should define both when nil comes first", () => {
    const [_, machine]: any = define((machine: any) => machine.state(null, ""));
    expect(machine.states.map((it: any) => it.name)).toEqual([null, ""]);
  });

  it("should mark only the nil state initial", () => {
    const [_, machine]: any = define((machine: any) => machine.state("", null));
    expect(machine.states.get(null).isInitial()).toBeTruthy();
    expect(machine.states.get("").isInitial()).toBeFalsy();
  });

  it("should list each state once by priority", () => {
    const [_, machine]: any = define((machine: any) => {
      machine.state("", null);
      machine.event("fill", (event: any) => event.transition({ from: null, to: "" }));
    });
    const byPriority: any = machine.states.byPriority();
    expect(byPriority.map((it: any) => it.name)).toEqual([null, ""]);
    expect(byPriority).toEqualRuby([...new Set(byPriority)]);
  });

  it("should match each value to its own state", async () => {
    const [klass, machine]: any = define((machine: any) => {
      machine.state("", null);
      machine.event("fill", (event: any) => event.transition({ from: null, to: "" }));
    });
    const object: any = new klass();
    expect(machine.states.match(object)).toBe(machine.states.get(null));
    await object.fill();
    expect(object.state).toEqual("");
    expect(machine.states.match(object)).toBe(machine.states.get(""));
  });

  it("should not match a blank value to the nil state", () => {
    // @ts-expect-error invalid on purpose
    const [klass, machine]: any = define();
    const object: any = new klass();
    object.state = "";
    expect(machine.states.get("", "value")).toBeNull();
    expect(machine.states.match(object)).toBeNull();
  });
});

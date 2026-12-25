import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { Branch } from "@blazetrails/state-machines/branch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithInvalidStateGuardsTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("state1", { initial: "parked" });
        (this as any).stateMachine("state2", { initial: "off" });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
      static readonly name = "Vehicle";
    };
    object = new klass();
  });

  it("should raise error for nonexistent machine", async () => {
    const branch: any = new Branch({ ifState: { nonexistent_machine: "on" } });
    const exception: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(exception.message).toEqual(
      "State machine 'nonexistent_machine' is not defined for Vehicle",
    );
  });

  it("should raise error for nonexistent state", async () => {
    const branch: any = new Branch({ ifState: { state1: "nonexistent_state" } });
    const exception: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(exception.message).toEqual(
      "State 'nonexistent_state' is not defined in state machine 'state1'",
    );
  });

  it("should raise error for nonexistent machine in unless", async () => {
    const branch: any = new Branch({ unlessState: { nonexistent_machine: "on" } });
    const exception: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(exception.message).toEqual(
      "State machine 'nonexistent_machine' is not defined for Vehicle",
    );
  });

  it("should raise error for nonexistent state in unless", async () => {
    const branch: any = new Branch({ unlessState: { state1: "nonexistent_state" } });
    const exception: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(exception.message).toEqual(
      "State 'nonexistent_state' is not defined in state machine 'state1'",
    );
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithInitializeArgumentsAndBlockTest", () => {
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    superclass = class {
      [key: string]: any;
      args: any = null;
      blockGiven: any = null;
      constructor(...localArgs: any[]) {
        const block = typeof localArgs.at(-1) === "function" ? localArgs.pop() : undefined;
        this.args = localArgs;
        this.blockGiven = block !== undefined;
      }
    };
    klass = class extends superclass {
      constructor(...args: any[]) {
        super(...args);
        this.initializeStateMachines();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    object = new klass(1, 2, 3, () => {});
  });

  it("should initialize state", () => {
    expect(object.state).toEqual("parked");
  });

  it("should preserve arguments", () => {
    expect(object.args).toEqual([1, 2, 3]);
  });

  it("should preserve block", () => {
    expect(object.blockGiven).toBeTruthy();
  });
});

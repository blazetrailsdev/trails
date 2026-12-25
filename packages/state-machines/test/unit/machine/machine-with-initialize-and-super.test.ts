import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithInitializeAndSuperTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    object = new klass();
  });

  it("should initialize state", () => {
    expect(object.state).toEqual("parked");
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithCustomInitializeTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor(state: any = null, options: any = {}) {
        this.state = state;
        this.initializeStateMachines(options);
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    object = new klass();
  });

  it("should initialize state", () => {
    expect(object.state).toEqual("parked");
  });

  it("should allow custom options", () => {
    machine.state("idling");
    object = new klass("idling", { static: "force" });
    expect(object.state).toEqual("parked");
  });
});

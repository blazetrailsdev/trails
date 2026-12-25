import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithoutInitializationTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor(attributes: any = {}) {
        for (const [attr, value] of Object.entries(attributes)) {
          rbFSend(this, `${attr}=`, value);
        }
      }
    };
    machine = new Machine(klass, { initial: "parked", initialize: false });
  });

  it("should not have an initial state", () => {
    const object: any = new klass();
    expect(object.state).toBeNull();
  });

  it("should still allow manual initialization", () => {
    klass = class extends klass {
      constructor(_attributes: any = {}) {
        super();
        this.initializeStateMachines();
      }
    };
    const object: any = new klass();
    expect(object.state).toEqual("parked");
  });
});

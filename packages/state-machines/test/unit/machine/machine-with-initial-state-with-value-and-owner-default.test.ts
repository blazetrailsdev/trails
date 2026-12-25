import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithInitialStateWithValueAndOwnerDefaultTest", () => {
  let klass: any;
  let machine: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    const stateMachineWithDefaults: any = class extends Machine {
      ownerClassAttributeDefault() {
        return 0;
      }
    };
    klass = newClass();
    machine = new stateMachineWithDefaults(klass, { initial: "parked" }, (machine: any) =>
      machine.state("parked", { value: 0 }),
    );
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not warn about wrong default", () => {
    expect(stderr.string()).toEqual("");
  });
});

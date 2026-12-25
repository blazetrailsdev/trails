import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithInitializeWithoutSuperTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {}
    };
    new Machine(klass, { initial: "parked" });
    object = new klass();
  });

  it("should not initialize state", () => {
    expect(object.state).toBeNull();
  });
});

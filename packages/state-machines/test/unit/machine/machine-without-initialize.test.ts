import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithoutInitializeTest", () => {
  let object: any;

  beforeEach(() => {
    const klass: any = newClass();
    new Machine(klass, { initial: "parked" });
    object = new klass();
  });

  it("should initialize state", () => {
    expect(object.state).toEqual("parked");
  });
});

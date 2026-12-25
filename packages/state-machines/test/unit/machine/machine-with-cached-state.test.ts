import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithCachedStateTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    state = machine.state("parked", { value: () => ({}), cache: true });
    object = new klass();
  });

  it("should use evaluated value", () => {
    expect(object.state).toBeInstanceOf(Object);
  });

  it("use same value across multiple objects", () => {
    expect(new klass().state).toEqualRuby(object.state);
  });
});

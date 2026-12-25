import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("MachineWithStatesWithRuntimeDependenciesTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked");
  });

  it("should not evaluate value during definition", () => {
    machine.state("parked", { value: () => raise(new ArgumentError()) });
  });

  it("should not evaluate if not initial state", () => {
    machine.state("parked", { value: () => raise(new ArgumentError()) });
    new klass();
  });
});

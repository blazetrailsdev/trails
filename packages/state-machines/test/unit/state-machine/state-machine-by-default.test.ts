import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";

describe("StateMachineByDefaultTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = klass.stateMachine();
  });

  it("should use state attribute", () => {
    expect(machine.attribute()).toEqual("state");
  });
});

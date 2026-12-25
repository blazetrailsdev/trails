import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithExistingMachinesWithSameAttributesOnOwnerSubclassTest", () => {
  let klass: any;
  let subclass: any;
  let firstGear: any;

  beforeEach(() => {
    klass = newClass();
    new Machine(klass, { initial: "parked" });
    new Machine(klass, "public_state", { initial: "idling", attribute: "state" });
    subclass = newClass(klass);
    new subclass();
  });

  it("should not copy sibling machines to subclass after initialization", () => {
    subclass.stateMachine("state", () => {});
    expect(subclass.stateMachine("public_state")).toEqualRuby(klass.stateMachine("public_state"));
  });

  it("should copy sibling machines to subclass after new state", () => {
    const subclassMachine: any = subclass.stateMachine("state", () => {});
    subclassMachine.state("first_gear");
    expect(subclass.stateMachine("public_state")).not.toEqualRuby(
      klass.stateMachine("public_state"),
    );
  });

  it("should copy new states to sibling machines", () => {
    const subclassMachine: any = subclass.stateMachine("state", () => {});
    firstGear = subclassMachine.state("first_gear");
    const secondSubclassMachine: any = subclass.stateMachine("public_state");
    expect(secondSubclassMachine.state("first_gear")).toEqualRuby(firstGear);
  });
});

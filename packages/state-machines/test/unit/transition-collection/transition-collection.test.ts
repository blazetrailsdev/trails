import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { assertRaises } from "../../support/assertions.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new TransitionCollection([], { invalid: true });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :actions, :after, :useTransactions",
    );
  });

  it("should raise exception if multiple transitions for same attribute specified", async () => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    const exception: any = await assertRaises(ArgumentError, () => {
      new TransitionCollection([
        new Transition(object, machine, "ignite", "parked", "idling"),
        new Transition(object, machine, "ignite", "parked", "idling"),
      ]);
    });
    expect(exception.message).toEqual(
      "Cannot perform multiple transitions in parallel for the same state machine attribute",
    );
  });
});

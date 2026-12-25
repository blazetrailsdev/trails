import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { rbModDefineMethod, rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

describe("TransitionCollectionWithActionHookErrorTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    rbModRemoveMethod(superclass, "save");
    rbModDefineMethod(superclass, "save", function (this: any) {
      return raise(new ArgumentError());
    });
    try {
      await new TransitionCollection([transition]).perform();
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
    }
  });

  it("should not write event", () => {
    expect(object.stateEvent).toBeNull();
  });

  it("should not write event transition", () => {
    expect(object.stateEventTransition).toBeNull();
  });
});

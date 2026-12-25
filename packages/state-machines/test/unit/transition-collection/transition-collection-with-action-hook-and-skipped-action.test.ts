import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionWithActionHookAndSkippedActionTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    result = await new TransitionCollection([transition], { actions: false }).perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should not run action", () => {
    expect(object.saved).toBeFalsy();
  });
});

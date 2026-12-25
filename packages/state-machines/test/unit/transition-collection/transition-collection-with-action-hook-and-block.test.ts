import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionWithActionHookAndBlockTest", () => {
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    ({ object, transition } = actionHook());
    result = await new TransitionCollection([transition]).perform(() => true);
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should not run action", () => {
    expect(object.saved).toBeFalsy();
  });
});

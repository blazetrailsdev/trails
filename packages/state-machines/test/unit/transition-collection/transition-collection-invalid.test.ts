import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionInvalidTest", () => {
  let transitions: any;

  beforeEach(() => {
    transitions = new TransitionCollection([false]);
  });

  it("should be empty", () => {
    expect(transitions).toHaveLength(0);
  });

  it("should not succeed", async () => {
    expect(await transitions.perform()).toBeFalsy();
  });

  it("should not run perform block", async () => {
    let ranBlock: any = false;
    await transitions.perform(() => {
      ranBlock = true;
    });
    expect(ranBlock).toBeFalsy();
  });
});

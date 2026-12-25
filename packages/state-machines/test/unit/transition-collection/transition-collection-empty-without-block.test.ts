import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionEmptyWithoutBlockTest", () => {
  let transitions: any;
  let result: any;

  beforeEach(async () => {
    transitions = new TransitionCollection();
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });
});

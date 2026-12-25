import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionByDefaultTest", () => {
  let transitions: any;

  beforeEach(() => {
    transitions = new TransitionCollection();
  });

  it("should not skip actions", () => {
    expect(transitions.skipActions).toBeFalsy();
  });

  it("should not skip after", () => {
    expect(transitions.skipAfter).toBeFalsy();
  });

  it("should use transaction", () => {
    expect(transitions.useTransactions).toBeTruthy();
  });

  it("should be empty", () => {
    expect(transitions).toHaveLength(0);
  });
});

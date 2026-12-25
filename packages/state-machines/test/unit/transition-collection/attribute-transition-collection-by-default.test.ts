import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("AttributeTransitionCollectionByDefaultTest", () => {
  let transitions: any;

  beforeEach(() => {
    transitions = new AttributeTransitionCollection();
  });

  it("should skip actions", () => {
    expect(transitions.skipActions).toBeTruthy();
  });

  it("should not skip after", () => {
    expect(transitions.skipAfter).toBeFalsy();
  });

  it("should not use transaction", () => {
    expect(transitions.useTransactions).toBeFalsy();
  });

  it("should be empty", () => {
    expect(transitions).toHaveLength(0);
  });
});

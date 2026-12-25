import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleUnlessConditionalsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should match if all are false", async () => {
    const branch: any = new Branch({ unless: [() => false, () => false] });
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should not match if any are true", async () => {
    let branch: any = new Branch({ unless: [() => true, () => false] });
    expect(await branch.matches(object)).toBeFalsy();
    branch = new Branch({ unless: [() => false, () => true] });
    expect(await branch.matches(object)).toBeFalsy();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleIfConditionalsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should match if all are true", async () => {
    const branch: any = new Branch({ if: [() => true, () => true] });
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should not match if any are false", async () => {
    let branch: any = new Branch({ if: [() => true, () => false] });
    expect(await branch.matches(object)).toBeFalsy();
    branch = new Branch({ if: [() => false, () => true] });
    expect(await branch.matches(object)).toBeFalsy();
  });
});

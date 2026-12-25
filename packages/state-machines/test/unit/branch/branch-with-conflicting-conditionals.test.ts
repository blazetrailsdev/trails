import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithConflictingConditionalsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should match if if is true and unless is false", async () => {
    const branch: any = new Branch({ if: () => true, unless: () => false });
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should not match if if is false and unless is true", async () => {
    const branch: any = new Branch({ if: () => false, unless: () => true });
    expect(await branch.matches(object)).toBeFalsy();
  });

  it("should not match if if is false and unless is false", async () => {
    const branch: any = new Branch({ if: () => false, unless: () => false });
    expect(await branch.matches(object)).toBeFalsy();
  });

  it("should not match if if is true and unless is true", async () => {
    const branch: any = new Branch({ if: () => true, unless: () => true });
    expect(await branch.matches(object)).toBeFalsy();
  });
});

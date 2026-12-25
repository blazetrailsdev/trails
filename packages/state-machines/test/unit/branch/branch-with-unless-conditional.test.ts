import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithUnlessConditionalTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should have an unless condition", () => {
    const branch: any = new Branch({ unless: () => true });
    expect(branch.unlessCondition).not.toBeNull();
  });

  it("should match if false", async () => {
    const branch: any = new Branch({ unless: () => false });
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should not match if true", async () => {
    const branch: any = new Branch({ unless: () => true });
    expect(await branch.matches(object)).toBeFalsy();
  });

  it("should be nil if unmatched", async () => {
    const branch: any = new Branch({ unless: () => true });
    expect(await branch.match(object)).toBeNull();
  });
});

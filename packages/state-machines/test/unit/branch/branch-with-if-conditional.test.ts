import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithIfConditionalTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should have an if condition", () => {
    const branch: any = new Branch({ if: () => true });
    expect(branch.ifCondition).not.toBeNull();
  });

  it("should match if true", async () => {
    const branch: any = new Branch({ if: () => true });
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should not match if false", async () => {
    const branch: any = new Branch({ if: () => false });
    expect(await branch.matches(object)).toBeFalsy();
  });

  it("should be nil if unmatched", async () => {
    const branch: any = new Branch({ if: () => false });
    expect(await branch.match(object)).toBeNull();
  });
});

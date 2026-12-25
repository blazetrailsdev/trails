import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithoutGuardsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should match if if is false", async () => {
    const branch: any = new Branch({ if: () => false });
    expect(await branch.matches(object, { guard: false })).toBeTruthy();
  });

  it("should match if if is true", async () => {
    const branch: any = new Branch({ if: () => true });
    expect(await branch.matches(object, { guard: false })).toBeTruthy();
  });

  it("should match if unless is false", async () => {
    const branch: any = new Branch({ unless: () => false });
    expect(await branch.matches(object, { guard: false })).toBeTruthy();
  });

  it("should match if unless is true", async () => {
    const branch: any = new Branch({ unless: () => true });
    expect(await branch.matches(object, { guard: false })).toBeTruthy();
  });
});

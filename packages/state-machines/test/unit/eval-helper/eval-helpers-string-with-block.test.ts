import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";

describe("EvalHelpersStringWithBlockTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("should call method on object with block", () => {});
});

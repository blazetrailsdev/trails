import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Matcher } from "@blazetrails/state-machines/matcher";

describe("MatcherByDefaultTest", () => {
  let matcher: any;

  beforeEach(() => {
    // @ts-expect-error invalid on purpose
    matcher = new Matcher();
  });

  it("should have no values", () => {
    expect(matcher.values).toHaveLength(0);
  });

  it("should filter all values", () => {
    expect(matcher.filter(["parked", "idling"])).toHaveLength(0);
  });
});

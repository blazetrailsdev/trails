import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Matcher } from "@blazetrails/state-machines/matcher";

describe("MatcherWithValueTest", () => {
  let matcher: any;

  beforeEach(() => {
    // @ts-expect-error invalid on purpose
    matcher = new Matcher(null);
  });

  it("should have values", () => {
    expect(matcher.values).toEqual([null]);
  });

  it("should filter unknown values", () => {
    expect(matcher.filter([null, "parked"])).toEqual([null]);
  });
});

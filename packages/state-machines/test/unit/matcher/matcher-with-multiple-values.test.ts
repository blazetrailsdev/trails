import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Matcher } from "@blazetrails/state-machines/matcher";

describe("MatcherWithMultipleValuesTest", () => {
  let matcher: any;

  beforeEach(() => {
    // @ts-expect-error invalid on purpose
    matcher = new Matcher(["parked", "idling"]);
  });

  it("should have values", () => {
    expect(matcher.values).toEqual(["parked", "idling"]);
  });

  it("should filter unknown values", () => {
    expect(matcher.filter(["parked", "first_gear"])).toEqual(["parked"]);
  });
});

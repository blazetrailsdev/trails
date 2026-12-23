import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { CollectionResponder } from "../../lib/index.js";

describe("CollectionResponder", () => {
  it("answers the resources when the last one is nil", () => {
    const resources = [null];
    expect(CollectionResponder.navigationLocation.call({ options: {}, resources })).toBe(resources);
  });
});

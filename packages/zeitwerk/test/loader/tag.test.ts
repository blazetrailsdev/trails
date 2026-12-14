import { afterEach, describe, expect, it } from "vitest";
import { Loader } from "../../lib/loader.js";
import { teardown } from "../support/loader-test.js";

describe("TestTag", () => {
  afterEach(teardown);

  it("a loader has a random tag by default", () => {
    const loader = new Loader();
    expect(loader.tag.length).toEqual(6);
  });

  it("the tag can be set to a custom value", () => {
    const loader = new Loader();
    loader.tag = "foo";
    expect(loader.tag).toEqual("foo");
  });

  it("tags are converted to strings", () => {
    const loader = new Loader();
    (loader as { tag: unknown }).tag = { toString: () => "foo" };
    expect(loader.tag).toEqual("foo");
  });
});

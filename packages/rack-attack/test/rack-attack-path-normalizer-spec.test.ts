import "./spec-helper.js";
import { describe, expect, it } from "vitest";

import { FallbackPathNormalizer, PathNormalizer } from "../lib/index.js";

describe("Rack::Attack::PathNormalizer", () => {
  it("should have a normalize_path method", () => {
    const subject = PathNormalizer;
    expect(subject.normalizePath("/foo")).toEqual("/foo");
  });

  describe("FallbackNormalizer", () => {
    const subject = FallbackPathNormalizer;

    it("#normalize_path does not change the path", () => {
      expect(subject.normalizePath("")).toEqual("");
    });
  });
});

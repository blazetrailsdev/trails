import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";

describe("Hashie", () => {
  it("has a version", () => {
    expect(Hashie.VERSION).not.toBeNil();
  });
});

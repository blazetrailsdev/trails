import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Contrib } from "../lib/contrib.js";

describe("Rack::Contrib", () => {
  it("should expose release", () => {
    expect(Contrib).toRespondTo("release");
  });
});

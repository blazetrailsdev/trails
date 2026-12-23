import { describe, expect, it } from "vitest";
import { Lines } from "../../lib/formatters/lines.js";

describe("Lograge::Formatters::Lines", () => {
  it("can serialize custom data", () => {
    expect(new Lines().call({ custom: "data" })).toEqual("custom=data");
  });
});

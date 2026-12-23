import { describe, expect, it } from "vitest";
import { Raw } from "../../lib/formatters/raw.js";

describe("Lograge::Formatters::Raw", () => {
  it("serializes custom attributes", () => {
    expect(new Raw().call({ custom: "data" })).toEqual({ custom: "data" });
  });
});

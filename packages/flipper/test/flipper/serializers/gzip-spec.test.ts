import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const { Gzip } = Flipper.Serializers;

describe("Flipper::Serializers::Gzip", () => {
  it("serializes and deserializes", () => {
    const serialized = Gzip.serialize("my data");
    expect(Gzip.deserialize(serialized)).toEqual("my data");
  });

  it("doesn't fail with nil", () => {
    expect(Gzip.serialize(null)).toBe(null);
    expect(Gzip.deserialize(null)).toBe(null);
  });
});

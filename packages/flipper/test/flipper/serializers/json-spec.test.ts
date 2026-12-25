import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const { Json } = Flipper.Serializers;

describe("Flipper::Serializers::Json", () => {
  it("serializes and deserializes", () => {
    const serialized = Json.serialize("my data");
    expect(Json.deserialize(serialized)).toEqual("my data");
  });

  it("doesn't fail with nil", () => {
    expect(Json.serialize(null)).toBeNull();
    expect(Json.deserialize(null)).toBeNull();
  });
});

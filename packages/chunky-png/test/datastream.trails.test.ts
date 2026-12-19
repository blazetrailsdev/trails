import { describe, expect, it } from "vitest";
import { Canvas, Datastream } from "../lib/chunky-png.js";

describe("ChunkyPNG::Datastream (trails)", () => {
  it("from_string reads what to_blob wrote", () => {
    const blob = new Canvas(3, 2).toBlob();
    expect(Datastream.fromString(blob).toBlob()).toEqual(blob);
  });

  it("imagedata inflates the IDAT chunks into the filtered pixelstream", () => {
    const ds = new Canvas(3, 2).toDatastream({ colorMode: 6, bitDepth: 8 });
    expect(ds.imagedata().length).toBe(2 * (1 + 3 * 4));
  });
});

import { attribute, drawState } from "./test-helper.js";
import { describe, expect, it } from "vitest";

describe("StateMachines::Graph", () => {
  it("should use ellipse as shape", async () => {
    const node = (await drawState()).getNode("parked");
    expect(attribute(node, "shape")).toBe("ellipse");
  });
});

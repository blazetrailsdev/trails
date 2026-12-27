import { attribute, drawState } from "./test-helper.js";
import { describe, expect, it } from "vitest";

describe("StateMachines::Graph", () => {
  it("should use doublecircle as shape", async () => {
    const node = (await drawState({}, { ignite: false })).getNode("parked");
    expect(attribute(node, "shape")).toBe("doublecircle");
  });
});

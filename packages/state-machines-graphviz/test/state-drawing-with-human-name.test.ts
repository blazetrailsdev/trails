import { attribute, drawState } from "./test-helper.js";
import { describe, expect, it } from "vitest";

describe("StateMachines::Graph", () => {
  it("should use description with human name as label", async () => {
    const graph = await drawState({ humanName: "Parked" }, { humanName: true });
    expect(attribute(graph.getNode("parked"), "label")).toBe("Parked");
  });
});

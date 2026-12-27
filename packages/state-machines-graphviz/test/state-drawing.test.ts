import { attribute, drawState } from "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { NodeModel } from "ts-graphviz";

describe("StateMachines::Graph", () => {
  let node: NodeModel | undefined;

  beforeEach(async () => {
    node = (await drawState({ value: 1 })).getNode("parked");
  });

  it("should use ellipse shape", () => {
    expect(attribute(node, "shape")).toBe("ellipse");
  });

  it("should set width to one", () => {
    expect(attribute(node, "width")).toBe("1");
  });

  it("should set height to one", () => {
    expect(attribute(node, "height")).toBe("1");
  });

  it("should use description as label", () => {
    expect(attribute(node, "label")).toBe("parked (1)");
  });
});

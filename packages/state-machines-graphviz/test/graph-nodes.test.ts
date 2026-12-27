import { attribute } from "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import { Graph } from "@blazetrails/state-machines-graphviz";
import type { NodeModel } from "ts-graphviz";

describe("StateMachines::Graph", () => {
  let graph: Graph;
  let node: NodeModel;

  beforeEach(async () => {
    graph = await Graph.new("test");
    node = graph.addNodes("parked", { shape: "ellipse" });
  });

  it("should return generated node", () => {
    expect(node).not.toBeNull();
  });

  it("should use specified name", () => {
    expect(graph.getNode("parked")).toBe(node);
  });

  it("should use specified options", () => {
    expect(attribute(node, "shape")).toBe("ellipse");
  });

  it("should set default font", () => {
    expect(attribute(node, "fontname")).toBe("Arial");
  });
});

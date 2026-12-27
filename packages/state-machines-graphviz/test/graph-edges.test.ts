import { attribute } from "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import { Graph } from "@blazetrails/state-machines-graphviz";
import type { EdgeModel } from "ts-graphviz";

describe("StateMachines::Graph", () => {
  let edge: EdgeModel;

  beforeEach(async () => {
    const graph = await Graph.new("test");
    graph.addNodes("parked", { shape: "ellipse" });
    graph.addNodes("idling", { shape: "ellipse" });
    edge = graph.addEdges("parked", "idling", { label: "ignite" });
  });

  it("should return generated edge", () => {
    expect(edge).not.toBeNull();
  });

  it("should use specified nodes", () => {
    const [nodeOne, nodeTwo] = edge.targets as { id: string }[];
    expect(nodeOne.id).toBe("parked");
    expect(nodeTwo.id).toBe("idling");
  });

  it("should use specified options", () => {
    expect(attribute(edge, "label")).toBe("ignite");
  });

  it("should set default font", () => {
    expect(attribute(edge, "fontname")).toBe("Arial");
  });
});

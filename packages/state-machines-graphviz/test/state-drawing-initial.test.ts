import { attribute, drawState } from "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { Graph } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph", () => {
  let graph: Graph;

  beforeEach(async () => {
    graph = await drawState({ initial: true });
  });

  it("should use ellipse as shape", () => {
    expect(attribute(graph.getNode("parked"), "shape")).toBe("ellipse");
  });

  it("should draw edge between point and state", () => {
    expect(graph.nodes.length).toBe(2);
    expect(graph.edges.length).toBe(1);
  });
});

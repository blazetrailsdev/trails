import "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import { Graph } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph", () => {
  let graph: Graph;

  beforeEach(async () => {
    graph = await Graph.new("test");
  });

  it("should have a default font", () => {
    expect(graph.font).toBe("Arial");
  });

  it("should use current directory for filepath", () => {
    expect(graph.filePath).toBe("doc/state-machines/test.png");
  });

  it("should have a default file format", () => {
    expect(graph.fileFormat).toBe("png");
  });

  it("should have a default orientation", () => {
    expect(graph.get("rankdir")).toBe("TB");
  });
});

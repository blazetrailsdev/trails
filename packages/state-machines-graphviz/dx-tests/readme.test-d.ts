import { Graph } from "@blazetrails/state-machines-graphviz/graphviz/graph";
import { describe, expectTypeOf, it } from "vitest";

describe("Graph", () => {
  it("is named, and written to a file", async () => {
    const graph = await Graph.new("vehicle", { format: "svg", orientation: "landscape" });
    expectTypeOf(graph).toEqualTypeOf<Graph>();
    expectTypeOf(graph.filePath).toEqualTypeOf<string>();
    expectTypeOf(graph.output()).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    Graph.new();
  });
});

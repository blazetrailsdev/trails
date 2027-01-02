import { describe, expectTypeOf, it } from "vitest";
import type { AssociationNotLoaded, Preloaded } from "@blazetrails/activerecord";
import { GraphRecord, type Corner, type Vertex } from "./vertex.js";

class Edge extends GraphRecord {
  static {
    this.belongsTo("sink", { className: "Corner" });
  }
}

class SpecialEdge extends Edge {
  static {
    this.belongsTo("source", { className: "Corner" });
  }
}

class Path extends GraphRecord {
  static {
    this.belongsTo("sink", { className: "Corner" });
  }
}

describe("a belongsTo a table-less superclass declares", () => {
  it("is not nullable where the subclass's foreign key is NOT NULL", async () => {
    const edge = new Edge();
    expectTypeOf(edge.source).toEqualTypeOf<
      | Vertex
      | AssociationNotLoaded<
          Vertex,
          ".includes('source') in the controller, typed Preloaded<Edge, 'source'>"
        >
    >();
    expectTypeOf(await edge.source).toEqualTypeOf<Vertex>();
    edge.source = null;
    // @ts-expect-error the writer takes a record, not a Promise
    edge.source = Promise.resolve(null);
  });

  it("stays nullable where the subclass has no such column", async () => {
    expectTypeOf(await new Path().source).toEqualTypeOf<Vertex | null>();
    expectTypeOf(await new Path().sink).toEqualTypeOf<Corner | null>();
  });

  it("compiles against the superclass when the subclass narrows it with a className", async () => {
    expectTypeOf(await new Edge().sink).toEqualTypeOf<Corner>();
    expectTypeOf(await new SpecialEdge().source).toEqualTypeOf<Corner>();
    expectTypeOf(await new SpecialEdge().sink).toEqualTypeOf<Corner>();
    const record: GraphRecord = new SpecialEdge();
    expectTypeOf(await record.source).toEqualTypeOf<Vertex | null>();
  });

  it("is assignable to the superclass once preloaded", () => {
    const edge = new Edge() as Preloaded<Edge, "source">;
    const record: Preloaded<GraphRecord, "source"> = edge;
    expectTypeOf(edge.source).toMatchTypeOf<Vertex>();
    expectTypeOf(record.source).toMatchTypeOf<Vertex | null>();
  });
});

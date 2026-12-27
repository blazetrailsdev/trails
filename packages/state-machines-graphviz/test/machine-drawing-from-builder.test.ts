import { newClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Machine } from "@blazetrails/state-machines";
import type {
  MachineBlock,
  MachineOptions,
} from "@blazetrails/state-machines/machine/configuration";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import { Builder } from "@blazetrails/state-machines-diagram";
import { Graph, Renderer, type DrawMachineOptions } from "@blazetrails/state-machines-graphviz";
import { toDot, type EdgeModel, type NodeModel } from "ts-graphviz";

describe("MachineDrawingFromBuilderTest", () => {
  let dir: string;
  let klass: MachineClass;

  beforeEach(() => {
    dir = Dir.mktmpdir("state-machines-graphviz");
    klass = newClass("Vehicle");
  });

  afterEach(async () => {
    await FileUtils.rmRfAsync(dir);
  });

  const machine = (
    name: string | MachineOptions = "state",
    options: MachineOptions | MachineBlock | null = null,
    block: MachineBlock | null = null,
  ): Machine => new Machine(klass, name, options, block);

  const draw = (machine: Machine, options: DrawMachineOptions = {}): Promise<Graph> =>
    Renderer.drawMachine(machine, { path: dir, format: "dot", ...options });

  const dot = (element: NodeModel | EdgeModel | undefined, name: string): string => {
    const source = toDot(element!);
    return new RegExp(`\\b${name} = ("(?:\\\\.|[^"\\\\])*")`).exec(source)?.[1] ?? "";
  };

  const edges = (graph: Graph): Map<string, EdgeModel> =>
    new Map(
      graph.edges.map((it) => [
        (it.targets as { id: string }[]).map((node) => node.id).join(" "),
        it,
      ]),
    );

  it("initial state has a start point and final state a double circle", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) =>
        m.event("ignite", (e) => e.transition({ parked: "idling" })),
      ),
    );

    const start = graph.getNode(Renderer.START_NODE_ID);

    expect(dot(start, "shape")).toBe('"point"');
    expect([...edges(graph).keys()]).toContain("* parked");
    expect(dot(graph.getNode("parked"), "shape")).toBe('"ellipse"');
    expect(dot(graph.getNode("idling"), "shape")).toBe('"doublecircle"');
  });

  it("a state both initial and final gets both markers", async () => {
    const graph = await draw(machine({ initial: "parked" }, (m) => m.state("parked")));

    expect(dot(graph.getNode("parked"), "shape")).toBe('"doublecircle"');
    expect([...edges(graph).keys()]).toContain("* parked");
  });

  it("guards read as the core runs them", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) =>
        m.event("drive", (e) =>
          e.transition(
            { parked: "moving" },
            {
              if: ["isEngineStarted", "fuel > 0"],
              unless: "isBraking",
              ifState: { gate: "unlocked" },
            },
          ),
        ),
      ),
    );

    const label = dot(edges(graph).get("parked moving"), "label");

    expect(label).toBe(
      '"drive\\n[if isEngineStarted && if (fuel > 0) && unless isBraking && ifState gate=unlocked]"',
    );
  });

  it("a state guard keeps its requirements together under its kind", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) =>
        m.event("drive", (e) =>
          e.transition(
            { parked: "moving" },
            {
              ifAnyState: { gate: "open", alarm: null },
              unlessAllStates: { gate: "closed", alarm: "on" },
            },
          ),
        ),
      ),
    );

    const label = dot(edges(graph).get("parked moving"), "label");

    expect(label).toBe(
      '"drive\\n[unlessAllStates (gate=closed, alarm=on) && ifAnyState (gate=open, alarm=nil)]"',
    );
  });

  it("an unguarded branch settles its source", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) =>
        m.event("go", (e) => {
          e.transition({ parked: "idling" }, { if: "isWarm" });
          e.transition({ parked: "moving" });
          e.transition({ parked: "stalled" });
        }),
      ),
    );

    expect([...edges(graph).keys()]).toEqual(["* parked", "parked idling", "parked moving"]);
  });

  it("callbacks show on the transitions they run on", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.beforeTransition({ from: "parked", do: "checkMirrors" });
        m.aroundTransition({ on: "ignite", do: "holdBrake" });
        m.afterTransition({ to: "idling", do: "logStart", if: "isLogging" });
        m.afterTransition({ from: "idling", do: "logStop" });
        m.event("ignite", (e) => e.transition({ parked: "idling" }));
        m.event("park", (e) => e.transition({ idling: "parked" }));
      }),
    );

    const ignite = edges(graph).get("parked idling");
    const park = edges(graph).get("idling parked");

    expect(dot(ignite, "taillabel")).toBe('"checkMirrors\\nholdBrake"');
    expect(dot(ignite, "headlabel")).toBe('"logStart (if isLogging)"');
    expect(dot(park, "taillabel")).toBe('""');
    expect(dot(park, "headlabel")).toBe('"logStop"');
  });

  it("callbacks show in the order the core runs them", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.aroundTransition({ on: "ignite", do: "holdBrake" });
        m.beforeTransition({ from: "parked", do: "checkMirrors" });
        m.afterTransition({ to: "idling", do: "logStart" });
        m.aroundTransition({ on: "ignite", do: "timeIt" });
        m.afterTransition({ on: "ignite", do: "logDone" });
        m.event("ignite", (e) => e.transition({ parked: "idling" }));
      }),
    );

    const ignite = edges(graph).get("parked idling");

    expect(dot(ignite, "taillabel")).toBe('"holdBrake\\ncheckMirrors\\ntimeIt"');
    expect(dot(ignite, "headlabel")).toBe('"logStart\\nlogDone"');
  });

  it("a transitions own callbacks show where the core runs them", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.beforeTransition({ do: "checkMirrors" });
        m.aroundTransition({ do: "holdBrake" });
        m.beforeTransition({ on: "ignite", do: "fastenBelt", if: "isPassengers" });
        m.afterTransition({ do: "logChange" });
        m.event("ignite", (e) =>
          e.transition(
            { parked: "idling" },
            { before: "primePump", around: "crank", after: ["logStart", "warmUp"] },
          ),
        );
      }),
    );

    const ignite = edges(graph).get("parked idling");

    expect(dot(ignite, "taillabel")).toBe(
      '"checkMirrors\\nholdBrake\\nfastenBelt (if isPassengers)\\nprimePump\\ncrank"',
    );
    expect(dot(ignite, "headlabel")).toBe('"logStart\\nwarmUp\\nlogChange"');
  });

  it("each branch shows its own callbacks", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.state("stalled");
        m.afterTransition({ do: "logChange" });
        m.event("ignite", (e) => {
          e.transition(
            { parked: "idling" },
            { if: "isFuel", around: "crank", before: "primePump" },
          );
          e.transition({ parked: "stalled" }, { after: "callTow" });
        });
        m.state("idling", (state) => {
          state.transition({ to: "parked" }, { on: "park", before: "setBrake" });
        });
      }),
    );

    const idling = edges(graph).get("parked idling");
    const stalled = edges(graph).get("parked stalled");
    const park = edges(graph).get("idling parked");

    expect(dot(idling, "taillabel")).toBe('"crank\\nprimePump"');
    expect(dot(idling, "headlabel")).toBe('"logChange"');
    expect(dot(idling, "label")).toBe('"ignite\\n[if isFuel]"');
    expect(dot(stalled, "taillabel")).toBe('""');
    expect(dot(stalled, "headlabel")).toBe('"callTow\\nlogChange"');
    expect(dot(park, "taillabel")).toBe('"setBrake"');
  });

  it("human names label states and events", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.state("parked", { humanName: "Parked" });
        m.event("ignite", { humanName: "Ignite" }, (e) => e.transition({ parked: "idling" }));
      }),
      { humanNames: true },
    );

    expect(dot(graph.getNode("parked"), "label")).toBe('"Parked"');
    expect(dot(edges(graph).get("parked idling"), "label")).toBe('"Ignite"');
  });

  it("the nil state and a state named nil are distinct nodes", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => {
        m.event("reset", (e) => e.transition({ parked: null }));
        m.event("named", (e) => e.transition({ parked: "nil" }));
      }),
    );

    expect(dot(graph.getNode("nil_state"), "label")).toBe('"nil"');
    expect(dot(graph.getNode("nil"), "label")).toBe('"nil"');
    expect([...edges(graph).keys()]).toEqual(["* parked", "parked nil_state", "parked nil"]);
  });

  it("names dot would misread are drawn as written", async () => {
    const graph = await draw(
      machine({ initial: "a\\N" }, (m) => {
        m.state("<b>x</b>");
        m.event("go", (e) => e.transition({ "a\\N": "<b>x</b>" }));
      }),
    );
    const source = await File.readAsync(File.join(dir, "Vehicle_state.dot"));
    const aliasId = Renderer.nodeId("a\\N");

    expect(aliasId).toBe("%615c4e");
    expect(dot(graph.getNode(aliasId), "label")).toBe('"a\\\\N"');
    expect(dot(graph.getNode("<b>x</b>"), "label")).toBe('"\\<b>x\\</b>"');
    expect(source).not.toMatch(/label = </);
  });

  it("a state named like the start point is not the start point", async () => {
    const graph = await draw(
      machine({ initial: "parked" }, (m) => m.event("go", (e) => e.transition({ parked: "*" }))),
    );

    expect(dot(graph.getNode("*"), "shape")).toBe('"point"');
    expect(dot(graph.getNode(Builder.stateId("*")), "label")).toBe('"*"');
  });

  it("an event draws its transitions and their states", async () => {
    const vehicle = machine({ initial: "parked" }, (m) => {
      m.event("ignite", (e) => e.transition({ parked: "idling" }));
      m.event("park", (e) => e.transition({ idling: "parked" }));
    });
    const graph = await Graph.new("event", { path: dir });

    await vehicle.events.get("ignite")!.draw(graph);

    expect([...edges(graph).keys()]).toEqual(["* parked", "parked idling"]);
    expect(dot(edges(graph).get("parked idling"), "label")).toBe('"ignite"');
  });

  it("a branch draws only its own transitions", async () => {
    const vehicle = machine({ initial: "parked" }, (m) =>
      m.event("go", (e) => {
        e.transition({ parked: "idling" }, { if: "isWarm" });
        e.transition({ parked: "moving" });
      }),
    );
    const event = vehicle.events.get("go")!;
    const graph = await Graph.new("branch", { path: dir });

    await event.branches.at(-1)!.draw(graph, event, []);

    expect([...edges(graph).keys()]).toEqual(["* parked", "parked moving"]);
  });
});

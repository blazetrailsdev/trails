import { vehicleClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Machine } from "@blazetrails/state-machines";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import type { Graph } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph", () => {
  let klass: MachineClass;
  let graph: Graph;

  beforeEach(async () => {
    klass = vehicleClass();
    const machine = new Machine(klass, "state_id", { initial: "parked" });
    machine.event("ignite", (event) => event.transition({ parked: "idling" }));
    machine.state("parked", { value: 1 });
    machine.state("idling", { value: 2 });

    graph = (await machine.draw()) as Graph;
  });

  it("should draw all states", () => {
    expect(graph.nodes.length).toBe(3);
  });

  it("should draw all events", () => {
    expect(graph.edges.length).toBe(2);
  });

  it("should draw machine", async () => {
    expect(await File.isExistAsync(`doc/state-machines/${klass.name}_state_id.png`)).toBeTruthy();
  });

  afterEach(async () => {
    await FileUtils.rmFAsync(`doc/state-machines/${klass.name}_state_id.png`);
  });
});

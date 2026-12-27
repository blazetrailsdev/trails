import { attribute, vehicleClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Machine } from "@blazetrails/state-machines";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import type { Graph } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph", () => {
  let klass: MachineClass;
  let machine: Machine;
  let path: string;

  beforeEach(() => {
    klass = vehicleClass();
    path = `doc/state-machines/${klass.name}_state.png`;
    machine = new Machine(klass, { initial: "parked" });
    machine.event("ignite", (event) => event.transition({ parked: "idling" }));
  });

  it("should raise exception if invalid option specified", async () => {
    await expect(machine.draw({ invalid: true })).rejects.toThrow(ArgumentError);
  });

  it("should save file with class name by default", async () => {
    await machine.draw();

    expect(await File.isExistAsync(path), "Failed to save file with class name").toBeTruthy();
  });

  it("should allow base name to be customized", async () => {
    const name = `@machine_${SecureRandom.hex(6)}`;
    await machine.draw({ name });
    path = `doc/state-machines/${name}.png`;

    expect(await File.isExistAsync(path)).toBeTruthy();
  });

  it("should allow format to be customized", async () => {
    await machine.draw({ format: "jpg" });
    path = `doc/state-machines/${klass.name}_state.jpg`;

    expect(await File.isExistAsync(path), "allow format to be custom").toBeTruthy();
  });

  it("should allow path to be customized", async () => {
    await machine.draw({ path: `${import.meta.dirname}/` });
    path = `${import.meta.dirname}/${klass.name}_state.png`;

    expect(await File.isExistAsync(path)).toBeTruthy();
  });

  it("should allow orientation to be landscape", async () => {
    const graph = (await machine.draw({ orientation: "landscape" })) as Graph;

    expect(graph.get("rankdir")).toBe("LR");
  });

  it("should allow orientation to be portrait", async () => {
    const graph = (await machine.draw({ orientation: "portrait" })) as Graph;

    expect(graph.get("rankdir")).toBe("TB");
  });

  it("should allow human names to be displayed", async () => {
    machine.event("ignite", { humanName: "Ignite" });
    machine.state("parked", { humanName: "Parked" });
    machine.state("idling", { humanName: "Idling" });
    const graph = (await machine.draw({ humanNames: true })) as Graph;

    expect(attribute(graph.getNode("parked"), "label")).toBe("Parked");
    expect(attribute(graph.getNode("idling"), "label")).toBe("Idling");
  });

  afterEach(async () => {
    await FileUtils.rmFAsync(path);
  });
});

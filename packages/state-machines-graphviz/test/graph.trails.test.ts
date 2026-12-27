import { newClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Machine } from "@blazetrails/state-machines";
import { Graph, Renderer } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph on trails", () => {
  let dir: string;

  beforeEach(() => {
    dir = Dir.mktmpdir("state-machines-graphviz");
  });

  afterEach(async () => {
    await FileUtils.rmRfAsync(dir);
  });

  it("draws a label holding a quote, a backslash or a newline as written", async () => {
    const machine = new Machine(newClass("Vehicle"), { initial: "parked" }, (machine) => {
      machine.state("parked", { humanName: 'a "b" \\N \\"c\nd' });
    });
    await Renderer.drawMachine(machine, { path: dir, format: "svg", humanNames: true });
    const svg = await File.readAsync(File.join(dir, "Vehicle_state.svg"));

    const lines = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, text]) => text);
    expect(lines.map((it) => it.replaceAll("&quot;", '"').replaceAll("&#45;", "-"))).toEqual([
      'a "b" \\N \\"c',
      "d",
    ]);
  });

  it("says to install Graphviz when dot is not on the PATH", async () => {
    const graph = await Graph.new("test", { path: dir });
    const path = ENV.PATH;
    setEnv("PATH", dir);
    try {
      await expect(graph.output()).rejects.toThrow("Install Graphviz");
    } finally {
      setEnv("PATH", path);
    }
  });

  it("raises what dot reports when it fails", async () => {
    const graph = await Graph.new("test", { path: dir, format: "nope" });
    await expect(graph.output()).rejects.toThrow(/could not write .*test\.nope: .*"nope"/);
  });
});

import "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Graph } from "@blazetrails/state-machines-graphviz";

describe("StateMachines::Graph", () => {
  let graphName: string;

  beforeEach(async () => {
    graphName = `test_${SecureRandom.hex(6)}`;
    const graph = await Graph.new(graphName);
    graph.addNodes("parked", { shape: "ellipse" });
    graph.addNodes("idling", { shape: "ellipse" });
    graph.addEdges("parked", "idling", { label: "ignite" });
    await graph.output();
  });

  it("should save file", async () => {
    expect(await File.isExistAsync(`doc/state-machines/${graphName}.png`)).toBeTruthy();
  });

  afterEach(async () => {
    await FileUtils.rmFAsync(`doc/state-machines/${graphName}.png`);
  });
});

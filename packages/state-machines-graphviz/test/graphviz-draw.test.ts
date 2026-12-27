import { newClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { Machine } from "@blazetrails/state-machines";
import { STDIORenderer } from "@blazetrails/state-machines/stdio-renderer";
import { Graphviz } from "@blazetrails/state-machines-graphviz";

async function leavesRendererAlone(load: () => Promise<unknown>): Promise<boolean> {
  vi.resetModules();
  const { Machine: machine } = await import("@blazetrails/state-machines");
  const before = machine.renderer;
  await load();
  return machine.renderer === before;
}

describe("GraphvizDrawTest", () => {
  let dir: string;

  beforeEach(() => {
    dir = Dir.mktmpdir("state-machines-graphviz");
  });

  afterEach(async () => {
    await FileUtils.rmRfAsync(dir);
  });

  it("draw uses graphviz whichever renderer machines use", async () => {
    const klass = newClass("GraphvizDrawLamp");
    constSet(TopLevel, "GraphvizDrawLamp", klass);
    klass.stateMachine({ initial: "off" }, (machine: Machine) => {
      machine.event("switch_on", (event) => event.transition({ off: "on" }));
    });
    const previous = Machine.renderer;
    Machine.renderer = STDIORenderer;

    try {
      await Graphviz.draw(" GraphvizDrawLamp ", { path: dir, format: "dot" });

      expect(await File.isExistAsync(File.join(dir, "GraphvizDrawLamp_state.dot"))).toBeTruthy();
    } finally {
      Machine.renderer = previous;
      rbModRemoveConst(TopLevel, "GraphvizDrawLamp");
    }
  });

  it("requiring the gem leaves the global renderer alone", async () => {
    expect(
      await leavesRendererAlone(() => import("@blazetrails/state-machines-graphviz")),
      "requiring state-machines-graphviz changed Machine.renderer",
    ).toBeTruthy();
  });

  it("requiring the draw task leaves the global renderer alone", async () => {
    expect(
      await leavesRendererAlone(
        () => import("@blazetrails/state-machines-graphviz/tasks/state-machines"),
      ),
      "loading the draw task changed Machine.renderer",
    ).toBeTruthy();
  });

  it("draw needs a class", async () => {
    await expect(Graphviz.draw(" , ", { path: dir })).rejects.toThrow(ArgumentError);
  });
});

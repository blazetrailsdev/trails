import { newClass } from "./test-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Application, DSL, Rake } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { block } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import type { Machine } from "@blazetrails/state-machines";

describe("state-machines:draw", () => {
  const { application } = Rake;
  const { Trails } = TopLevel;
  let dir: string;
  let env: Record<string, string>;

  beforeEach(async () => {
    dir = Dir.mktmpdir("state-machines-graphviz");
    env = {};
    TopLevel.Trails = undefined;
    Rake.application = new Application();
    await rbFLoad(File.expandPath("../lib/tasks/state-machines.ts", import.meta.dirname));
    for (const name of ["TaskLamp", "TaskFan"]) {
      const klass = newClass(name);
      constSet(TopLevel, name, klass);
      klass.stateMachine({ initial: "off" }, (machine: Machine) => {
        machine.state("off", { humanName: "Switched off" });
      });
      klass.stateMachine("alarm", { initial: "quiet" });
    }
  });

  afterEach(async () => {
    for (const name of Object.keys(env)) setEnv(name, null);
    for (const name of ["TaskLamp", "TaskFan"]) rbModRemoveConst(TopLevel, name);
    Rake.application = application;
    TopLevel.Trails = Trails;
    vi.restoreAllMocks();
    await FileUtils.rmRfAsync(dir);
  });

  const invoke = async (settings: Record<string, string>) => {
    env = { TARGET: dir, FORMAT: "dot", ...settings };
    for (const [name, value] of Object.entries(env)) setEnv(name, value);
    await (await Rake.application!.get("state-machines:draw")).invoke();
  };

  it("draws every machine of each class", async () => {
    await invoke({ CLASS: "TaskLamp,TaskFan" });

    expect(Dir.children(dir).sort()).toEqual([
      "TaskFan_alarm.dot",
      "TaskFan_state.dot",
      "TaskLamp_alarm.dot",
      "TaskLamp_state.dot",
    ]);
  });

  it("passes FONT, ORIENTATION and HUMAN_NAMES to the renderer", async () => {
    await invoke({
      CLASS: "TaskLamp",
      FONT: "Courier",
      ORIENTATION: "landscape",
      HUMAN_NAMES: "true",
    });

    const source = await File.readAsync(File.join(dir, "TaskLamp_state.dot"));
    expect(source).toContain("rankdir=LR");
    expect(source).toContain("fontname=Courier");
    expect(source).toContain("Switched off");
  });

  it("loads FILE outside an app", async () => {
    await expect(invoke({ CLASS: "TaskLamp", FILE: `${dir}/missing.ts` })).rejects.toThrow(
      /missing\.ts/,
    );
  });

  it("ignores FILE and runs the environment task in an app", async () => {
    TopLevel.Trails = {} as unknown as typeof Trails;
    const puts = vi.spyOn(STDOUT, "puts").mockReturnValue(null);
    const environment = vi.fn();
    DSL.task("environment", block(environment));

    await invoke({ CLASS: "TaskLamp", FILE: `${dir}/missing.ts` });

    expect(puts).toHaveBeenCalledWith(
      "Files are automatically loaded in Trails; ignoring FILE option",
    );
    expect(environment).toHaveBeenCalledOnce();
    expect(Dir.children(dir)).toContain("TaskLamp_state.dot");
  });
});

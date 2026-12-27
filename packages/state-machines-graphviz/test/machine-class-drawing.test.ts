import "./test-helper.js";
import { describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { Machine } from "@blazetrails/state-machines";
import { Switch } from "./files/switch.js";

const switchMachine = (): Machine =>
  [...(Switch as unknown as { stateMachines: Map<string, Machine> }).stateMachines.values()][0];

describe("StateMachines::Machine", () => {
  it("should load files", () => {
    const machine = switchMachine();

    expect(Switch).toBeTruthy();
    expect(machine).toBeTruthy();
  });

  it("should allow path and format to be customized", async () => {
    const machine = switchMachine();
    const outputPath = import.meta.dirname;
    await machine.draw({ path: outputPath, format: "jpg" });

    expect(await File.isExistAsync(`${outputPath}/${Switch.name}_state.jpg`)).toBeTruthy();
    await FileUtils.rmFAsync(`${outputPath}/${Switch.name}_state.jpg`);
  });
});

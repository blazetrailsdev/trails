import "./test-helper.js";
import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { Machine } from "@blazetrails/state-machines";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";

describe("StateMachines::Machine", () => {
  let Switch: MachineClass;

  const switchFile = (): string => File.expandPath(`${import.meta.dirname}/files/switch.ts`);

  const switchMachine = async (): Promise<Machine> => {
    ({ Switch } = await import(switchFile()));
    return [...Switch.stateMachines.values()][0];
  };

  it("should load files", async () => {
    const machine = await switchMachine();

    expect(Switch).toBeTruthy();
    expect(machine).toBeTruthy();
  });

  it("should allow path and format to be customized", async () => {
    const machine = await switchMachine();
    const outputPath = import.meta.dirname;
    await machine.draw({ path: outputPath, format: "jpg" });

    expect(await File.isExistAsync(`${outputPath}/${Switch.name}_state.jpg`)).toBeTruthy();
    await FileUtils.rmAsync(
      await Dir.globAsync(`{.,${outputPath}}/${Switch.name}_state.{jpg,png}`),
    );
  });
});

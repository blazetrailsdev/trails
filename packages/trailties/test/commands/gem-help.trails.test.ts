import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { buildTemplates } from "@blazetrails/trails-tsc";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { invoke } from "../../lib/command.js";
import { GemHelpCommand } from "../../lib/commands/gem-help.js";

describe("Trails::Command::GemHelpCommand", () => {
  it("invoke gem_help prints the gem USAGE", async () => {
    const dir = Dir.mktmpdir();
    const source = await GemHelpCommand.usagePath();
    const usage = File.join(dir, "USAGE");
    const usagePath = vi.spyOn(GemHelpCommand, "usagePath").mockResolvedValue(usage);
    try {
      await File.writeAsync(usage, await File.readAsync(source!));
      await buildTemplates([usage]);
      const output = await capture(":stdout", () => invoke("gem_help", []));
      expect(output).toContain("trails COMMAND [options]");
      expect(output).toContain("plugin new   Create a new Trails railtie or engine");
    } finally {
      usagePath.mockRestore();
      await FileUtils.rmRfAsync(dir);
    }
  }, 30_000);
});

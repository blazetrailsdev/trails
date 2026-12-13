import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { UpdateCommand } from "../../lib/commands/app/update-command.js";
import { Trails } from "../../lib/trails.js";

describe("UpdateCommand", () => {
  let root: string;

  beforeEach(async () => {
    root = File.join(Dir.tmpdir(), `trails-app-update-${SecureRandom.hex(8)}`);
    await FileUtils.mkdirPAsync(root);
    vi.spyOn(Trails, "root").mockReturnValue(new Pathname(root) as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await FileUtils.rmRfAsync(root);
  });

  it("reads from vite.config.ts whether development is one process", async () => {
    const command = Object.create(UpdateCommand.prototype) as { isInProcess(): Promise<boolean> };
    expect(await command.isInProcess()).toBe(false);
    for (const [plugin, inProcess] of [
      ["trailsPlugin()", false],
      ["trailsPlugin({ server: false })", false],
      ["trailsPlugin({ server: true })", true],
      ['trailsPlugin({\n  target: "node",\n  server: true,\n})', true],
    ] as const) {
      await File.writeAsync(
        File.join(root, "vite.config.ts"),
        `plugins: [RubyPlugin(), ${plugin}]`,
      );
      expect(await command.isInProcess()).toBe(inProcess);
    }
  });
});

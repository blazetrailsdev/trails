import { describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { EventedFileUpdateChecker } from "../lib/evented-file-update-checker.js";

describe("EventedFileUpdateChecker::Core", () => {
  it("does not watch a directory beneath a gem path", async () => {
    const root = File.realpath(Dir.mktmpdir());
    const app = File.join(root, "app");
    const gems = File.join(root, "gems");
    FileUtils.mkdirP(app);
    FileUtils.mkdirP(gems);
    const core = await EventedFileUpdateChecker.Core.new([], { [app]: [] });
    const path = vi.spyOn(Gem, "path", "get").mockReturnValue([gems]);
    try {
      expect(core.directoriesToWatch().map(String)).toEqual([app]);
      path.mockReturnValue([root]);
      expect(core.directoriesToWatch()).toEqual([]);
    } finally {
      path.mockRestore();
      await core.stop();
      FileUtils.rmRf(root);
    }
  });
});

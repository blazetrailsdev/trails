import { describe, expect, it, vi } from "vitest";
import { Plugins } from "@blazetrails/rackup";
import { Errno, Process } from "@blazetrails/ruby-compat";
import "../lib/puma/plugin/solid-queue.js";

class ClosedOutputLogWriter {
  constructor(private readonly error: new () => Error) {}

  log(): void {
    throw new this.error();
  }
}

describe("PumaPluginTest", () => {
  for (const [name, error] of [
    ["Errno::EIO", Errno.EIO],
    ["Errno::EPIPE", Errno.EPIPE],
    ["Errno::EBADF", Errno.EBADF],
  ] as const) {
    it(`monitor still stops the process when shutdown logging fails with ${name}`, async () => {
      const plugin = new (await Plugins.find("solid_queue"))() as unknown as {
        logWriter: unknown;
        isPumaDead(): boolean;
        monitor(processDead: string, message: string): Promise<void>;
      };
      plugin.logWriter = new ClosedOutputLogWriter(error);

      vi.spyOn(plugin, "isPumaDead").mockReturnValue(true);
      const kill = vi.spyOn(Process, "kill").mockReturnValue(1);

      await plugin.monitor("isPumaDead", "Detected Puma has gone away, stopping Solid Queue...");
      expect(kill).toHaveBeenCalledWith("INT", Process.pid);
      kill.mockRestore();
    });
  }
});

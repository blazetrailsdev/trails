import { describe, expect, it, vi } from "vitest";
import { App } from "@blazetrails/ember-cli-trails/app";
import { BuildMonitor } from "@blazetrails/ember-cli-trails/build-monitor";
import { DevServer } from "@blazetrails/ember-cli-trails/dev-server";
import type { PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { Shell } from "@blazetrails/ember-cli-trails/shell";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Process } from "@blazetrails/ruby-compat/process";
import { TCPServer } from "@blazetrails/ruby-compat/socket";
import "./trails-helper.js";

describe("EmberCli::DevServer#port", () => {
  it("allocates again after a failed allocation", async () => {
    const devServer = new DevServer({
      name: "frontend",
      paths: { log: () => new Pathname("ember.log") },
      shell: { startDevServer: vi.fn(), isDevServerRunning: () => false },
    });
    vi.spyOn(TCPServer, "new").mockRejectedValueOnce(new Errno.EADDRNOTAVAIL());

    await expect(devServer.port()).rejects.toBeInstanceOf(Errno.EADDRNOTAVAIL);

    expect(await devServer.port()).toBeGreaterThan(0);
  });
});

describe("EmberCli::Shell#build_and_watch", () => {
  it("starts one build for concurrent callers", async () => {
    const root = new Pathname(Dir.mktmpdir());
    const paths = {
      root: () => root,
      ember: () => "sleep 30 #",
      isVite: () => false,
      dist: () => root.join("dist"),
      lockfile: () => root.join("build.lock"),
      buildErrorFile: () => root.join("error.txt"),
    };
    const shell = new Shell({ paths: paths as unknown as PathSet });
    const detach = vi.spyOn(Process, "detach");

    try {
      await Promise.all([shell.buildAndWatch(), shell.buildAndWatch()]);

      expect(detach).toHaveBeenCalledOnce();
    } finally {
      shell.stop();
      await root.rmtree();
    }
  });
});

describe("EmberCli::App#prepare", () => {
  it("resets the build once for concurrent callers", async () => {
    const reset = vi.spyOn(BuildMonitor.prototype, "reset");
    vi.spyOn(Shell.prototype, "test").mockResolvedValue({ isSuccess: () => true } as never);
    const app = new App("foo", { path: Dir.mktmpdir() });

    await Promise.all([app.test(), app.test()]);

    expect(reset).toHaveBeenCalledOnce();
  });
});

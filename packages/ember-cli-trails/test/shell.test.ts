import type {} from "@blazetrails/vitest-matchers";
import { afterEach, describe, expect, it } from "vitest";
import type { PackageManager, PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { Shell } from "@blazetrails/ember-cli-trails/shell";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

describe("EmberCli::Shell", () => {
  describe("#test", () => {
    it("returns a successful status when the suite passes", async () => {
      const shell = buildShell({ ember: "true" });

      const status = await shell.test();

      expect(status.isSuccess()).toBe(true);
    });

    it("returns an unsuccessful status when the suite fails", async () => {
      const shell = buildShell({ ember: "false" });

      const status = await shell.test();

      expect(status.isSuccess()).not.toBe(true);
    });
  });

  describe("#install", () => {
    let _installRoot: Pathname | null = null;

    it("prunes and installs with npm by default", async () => {
      const shell = await buildInstallingShell({ packageManager: "npm" });

      await shell.install();

      expect(await commandsRun()).toEqual(["npm prune", "npm install"]);
    });

    it("installs with yarn when yarn is the package manager", async () => {
      const shell = await buildInstallingShell({ packageManager: "yarn" });

      await shell.install();

      expect(await commandsRun()).toEqual(["yarn install"]);
    });

    it("installs with pnpm when pnpm is the package manager", async () => {
      const shell = await buildInstallingShell({ packageManager: "pnpm" });

      await shell.install();

      expect(await commandsRun()).toEqual(["pnpm install"]);
    });

    async function buildInstallingShell({
      packageManager,
    }: {
      packageManager: PackageManager;
    }): Promise<Shell> {
      const [npm, yarn, pnpm] = [
        await fakePackageManager("npm"),
        await fakePackageManager("yarn"),
        await fakePackageManager("pnpm"),
      ];
      const paths = {
        packageManager: () => packageManager,
        npm: () => npm,
        yarn: () => yarn,
        pnpm: () => pnpm,
        ember: () => "true",
        gemfile: () => installRoot().join("Gemfile"),
        bowerJson: () => installRoot().join("bower.json"),
        root: () => installRoot(),
        log: () => new Pathname(File.NULL),
      };

      return new Shell({ paths: paths as unknown as PathSet });
    }

    async function fakePackageManager(name: string): Promise<Pathname> {
      const script = installRoot().join(name);
      await script.write(["#!/bin/sh", `echo "${name} $*" >> "${commandsLog()}"`, ""].join("\n"));
      File.chmod(0o755, script.toString());
      return script;
    }

    async function commandsRun(): Promise<string[]> {
      return (await commandsLog().read()).trimEnd().split("\n");
    }

    function commandsLog(): Pathname {
      return installRoot().join("commands.log");
    }

    function installRoot(): Pathname {
      return (_installRoot ??= new Pathname(Dir.mktmpdir("ember-cli-trails install")));
    }

    afterEach(async () => {
      if (_installRoot) {
        await _installRoot.rmtree();
        _installRoot = null;
      }
    });
  });

  function buildShell({ ember }: { ember: string }): Shell {
    const paths = {
      ember: () => ember,
      root: () => new Pathname(Dir.pwd()),
      log: () => new Pathname(File.NULL),
    };

    return new Shell({ paths: paths as unknown as PathSet });
  }
});

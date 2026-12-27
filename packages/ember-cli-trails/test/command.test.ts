import "./trails-helper.js";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it, vi } from "vitest";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { Command } from "@blazetrails/ember-cli-trails/command";
import type { PathSet } from "@blazetrails/ember-cli-trails/path-set";

describe("EmberCli::Command", () => {
  describe("#test", () => {
    it("builds an `ember test` command", () => {
      const paths = buildPaths({ ember: "path/to/ember" });
      const command = buildCommand({ paths });

      expect(command.test()).toBe("path/to/ember test --environment test");
    });

    it("quotes an `ember` executable whose path contains spaces", () => {
      const paths = buildPaths({ ember: "path with spaces/ember" });
      const command = buildCommand({ paths });

      expect(command.test()).toBe("path\\ with\\ spaces/ember test --environment test");
    });
  });

  describe("#build", () => {
    it("builds an `ember build` command", () => {
      const paths = buildPaths({ ember: "path/to/ember" });
      const command = buildCommand({ paths });

      expect(command.build()).toMatch(/path\/to\/ember build/);
    });

    describe("when building in production", () => {
      it("includes the `--environment production` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths });
        vi.spyOn(EmberCli, "env").mockReturnValue("production");

        expect(command.build()).toMatch(/--environment 'production'/);
      });
    });

    describe("when building in any other environment", () => {
      it("includes the `--environment development` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths });
        vi.spyOn(EmberCli, "env").mockReturnValue("test");

        expect(command.build()).toMatch(/--environment 'development'/);
      });
    });

    it("includes the `--output-path` flag", () => {
      const paths = buildPaths({ dist: "path/to/dist" });
      const command = buildCommand({ paths });

      expect(command.build()).toMatch(/--output-path 'path\/to\/dist'/);
    });

    describe("when configured not to watch", () => {
      it("excludes the `--watch` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths });

        expect(command.build()).not.toMatch(/--watch/);
      });
    });

    describe("when configured not to be silent", () => {
      it("exludes the `--silent` flag", () => {
        let paths = buildPaths();
        let command = buildCommand({ paths });

        expect(command.build()).not.toMatch(/--silent/);

        paths = buildPaths();
        command = buildCommand({ paths, options: { silent: false } });

        expect(command.build()).not.toMatch(/--silent/);
      });
    });

    describe("when configured to be silent", () => {
      it("includes `--silent` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths, options: { silent: true } });

        expect(command.build()).toMatch(/--silent/);
      });
    });

    describe("when not configured to watch", () => {
      it("omits the `--watcher` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths, options: { watcher: "foo" } });

        expect(command.build()).not.toMatch(/--watcher/);
      });
    });

    describe("when configured to watch", () => {
      it("includes the `--watch` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths });

        expect(command.build({ watch: true })).toMatch(/--watch/);
      });

      it("defaults to configuration for the `--watcher` flag", () => {
        const paths = buildPaths();
        const command = buildCommand({ paths });
        vi.spyOn(EmberCli, "configuration").mockReturnValue({ watcher: "bar" } as never);

        expect(command.build({ watch: true })).toMatch(/--watcher 'bar'/);
      });

      describe("when a watcher is configured", () => {
        it("configures the build with the value", () => {
          const paths = buildPaths();
          const command = buildCommand({ paths, options: { watcher: "foo" } });

          expect(command.build({ watch: true })).toMatch(/--watcher 'foo'/);
        });
      });
    });
  });

  describe("#build for a Vite-based application", () => {
    it("builds a `vite build` command writing to the output path", () => {
      const paths = buildPaths({ isVite: true, vite: "path/to/vite", dist: "path/to/dist" });
      const command = buildCommand({ paths });

      expect(command.build()).toMatch(/path\/to\/vite build/);
      expect(command.build()).toMatch(/--mode 'development'/);
      expect(command.build()).toMatch(/--outDir 'path\/to\/dist'/);
      expect(command.build()).toMatch(/--emptyOutDir/);
    });

    it("quotes a `vite` executable whose path contains spaces", () => {
      const paths = buildPaths({ isVite: true, vite: "path with spaces/vite" });
      const command = buildCommand({ paths });

      expect(command.build()).toStartWith("path\\ with\\ spaces/vite build");
    });

    it("does not pass the flags `ember build` takes", () => {
      const paths = buildPaths({ isVite: true, vite: "path/to/vite" });
      const command = buildCommand({ paths, options: { watcher: "events" } });

      expect(command.build({ watch: true })).not.toMatch(/--watch/);
      expect(command.build({ watch: true })).not.toMatch(/--environment/);
    });

    it("quiets the build when configured to be silent", () => {
      const paths = buildPaths({ isVite: true, vite: "path/to/vite" });

      expect(buildCommand({ paths }).build()).not.toMatch(/--logLevel/);

      const command = buildCommand({ paths, options: { silent: true } });

      expect(command.build()).toMatch(/--logLevel error/);
    });
  });

  function buildPaths(options: Record<string, unknown> = {}): PathSet {
    const values: Record<string, unknown> = { isVite: false, ember: "", dist: "", ...options };
    return Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, () => value]),
    ) as unknown as PathSet;
  }

  function buildCommand(options: ConstructorParameters<typeof Command>[0]): Command {
    return new Command(options);
  }
});

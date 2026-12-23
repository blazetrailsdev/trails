import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onLoad, resetLoadHooks } from "@blazetrails/activesupport";
import type { DrawCallback, Mapper } from "@blazetrails/actionpack";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { RoutesReloader, type RouteSetLike } from "../../lib/application/routes-reloader.js";
import { Trails } from "../../lib/trails.js";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

type Counted = RouteSetLike & { calls: string[]; draw(block: DrawCallback): void };
const trails = new URL("../../lib/trails.ts", import.meta.url).href;
const makeRouteSet = (): Counted => {
  const r: Counted = {
    disableClearAndFinalize: false,
    drawPaths: [],
    calls: [],
    clearBang: () => void r.calls.push("clear"),
    finalizeBang: () => void r.calls.push("finalize"),
    eagerLoadBang: () => void r.calls.push("eagerLoad"),
    draw: (block: DrawCallback) => {
      const mapper = {
        get: (path: string) => void r.calls.push(`get ${path}`),
      } as unknown as Mapper;
      block.call(mapper);
    },
  };
  return r;
};

describe("RoutesReloader", () => {
  let tmp: string;
  beforeEach(() => {
    resetLoadHooks();
    tmp = Dir.mktmpdir("routes_reloader");
  });
  afterEach(() => {
    resetLoadHooks();
    FileUtils.rmRf(tmp);
    Trails.application = null;
  });

  it("test_reload_clears_finalizes_eager_loads_and_runs_after_load_paths", async () => {
    const r = new RoutesReloader();
    expect([r.paths, r.routeSets, r.externalRoutes]).toEqual([[], [], []]);
    expect(r.eagerLoad).toBe(false);
    expect(r.loaded).toBe(false);
    const a = makeRouteSet();
    r.routeSets.push(a);
    Trails.application = { routes: () => a } as never;
    for (const name of ["a", "b"]) {
      File.write(
        `${tmp}/routes-${name}.ts`,
        `import { Trails } from "${trails}";\n` +
          `Trails.application.routes().draw(function () { this.get("/${name}"); });\n`,
      );
      r.paths.push(`${tmp}/routes-${name}.ts`);
    }
    r.eagerLoad = true;
    const after = vi.fn();
    r.runOnceAfterLoadPaths = after;
    await r.prefetchBang();
    r.reloadBang();
    expect(after).toHaveBeenCalledOnce();
    expect(a.calls).toEqual(["clear", "get /a", "get /b", "finalize", "eagerLoad"]);
    expect(a.disableClearAndFinalize).toBe(false);
  });

  it("test_reload_reverts_disable_flag_even_when_loader_throws", async () => {
    const r = new RoutesReloader();
    const a = makeRouteSet();
    r.routeSets.push(a);
    File.write(`${tmp}/boom.ts`, `throw new Error("load failed");\n`);
    r.paths.push(`${tmp}/boom.ts`);
    await expect(r.prefetchBang()).rejects.toThrow(/load failed/);
    expect(a.disableClearAndFinalize).toBe(false);
  });

  it("test_execute_unless_loaded_runs_once_and_fires_after_routes_loaded", async () => {
    const r = new RoutesReloader();
    const fired: unknown[] = [];
    onLoad("after_routes_loaded", (a) => void fired.push(a));
    const app = { tag: "app" };
    Trails.application = app as never;
    expect([r.executeUnlessLoaded(), r.loaded, fired]).toEqual([true, true, [app]]);
    expect(r.executeUnlessLoaded()).toBe(false);
    expect(fired).toEqual([app]);
  });

  describe("RoutesReloaderTest", () => {
    class FakeFileWatcher {
      private _execute: () => void;
      constructor(execute: () => void) {
        this._execute = execute;
      }
      new(): this {
        return this;
      }
      execute(): void {
        this._execute();
      }
    }

    const buildReloader = (execute: () => void): RoutesReloader => {
      const fileWatcher = new FakeFileWatcher(execute);
      const ctor = function () {
        return fileWatcher.new();
      };
      return new RoutesReloader({ fileWatcher: ctor as never });
    };

    beforeEach(() => {
      Trails.application = { tag: "app" } as never;
    });

    it("loaded reports whether the routes are loaded", () => {
      const reloader = buildReloader(() => {});

      expect(reloader.loaded).toBeFalsy();

      expect(reloader.executeUnlessLoaded()).toBe(true);
      expect(reloader.loaded).toBeTruthy();
    });

    it("execute marks the routes as loaded", () => {
      const reloader = buildReloader(() => {});

      reloader.execute();

      expect(reloader.loaded).toBeTruthy();
    });

    it("execute does not leave the routes to be drawn again", () => {
      let draws = 0;
      const reloader = buildReloader(() => void (draws += 1));

      reloader.execute();

      expect(reloader.executeUnlessLoaded()).toBe(false);
      expect(draws).toBe(1);
    });

    it("a failed execute leaves the routes unloaded", () => {
      const reloader = buildReloader(() => {
        throw new RuntimeError("invalid routes");
      });

      expect(() => reloader.execute()).toThrow(RuntimeError);

      expect(reloader.loaded).toBeFalsy();
    });

    // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "`method_missing` definers in this package"
    it.skip("a failed initial load is surfaced to waiting threads and retried", () => {});
  });
});

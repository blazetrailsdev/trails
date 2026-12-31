import { afterEach, describe, expect, it, vi } from "vitest";
import { Logger, TopLevel } from "@blazetrails/activesupport";
import { constDefined, Dir, File, FileUtils, Pathname } from "@blazetrails/ruby-compat";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Runtime } from "@blazetrails/rack";
import { EnvironmentInquirer } from "@blazetrails/activesupport";
import { ViteAssets } from "@blazetrails/vite-assets";
import { Assets } from "../lib/assets.js";
import "../lib/config.js";
import { Engine } from "../lib/engine.js";

describe("ViteTrails::Engine", () => {
  it("vite_trails.bootstrap sees Trails::Server once the server command loads", async () => {
    await import("../../trailties/lib/commands/server.js");
    expect(constDefined(TopLevel, "Trails::Server")).toBe(true);
  }, 60_000);

  describe("vite_trails.assets", () => {
    afterEach(() => vi.restoreAllMocks());

    it.each([
      ["development", false, true],
      ["production", false, false],
      ["production", true, true],
    ])(
      "in %s with autoBuild %s serves app/assets on request: %s",
      async (env, autoBuild, serves) => {
        vi.spyOn(ViteAssets, "config").mockReturnValue({ autoBuild } as never);
        vi.spyOn(TopLevel.Trails!, "env", "get").mockReturnValue(new EnvironmentInquirer(env));
        const load = vi.spyOn(Assets, "loadDigestedPaths").mockResolvedValue();
        const insertBefore = vi.fn();

        const initializer = (Engine.instance() as Engine).initializers.find(
          ({ name }) => name === "vite_trails.assets",
        )!;
        await initializer.run({ middleware: { insertBefore } });

        expect(insertBefore.mock.calls).toEqual(serves ? [[Runtime, Assets]] : []);
        expect(load).toHaveBeenCalledTimes(serves ? 0 : 1);
      },
    );
  });

  it("finds the assets of every engine, in the order railtiesOrder gives them", async () => {
    const { Application } = await import("@blazetrails/trailties");
    const root = File.realpath(Dir.mktmpdir());
    try {
      for (const dir of ["app", "first/app/assets", "last/app/assets", "bare"])
        FileUtils.mkdirP(File.join(root, dir));
      const engine = (name: string) =>
        Object.create(TrailsEngine.prototype, {
          paths: {
            value: () =>
              new Map([
                ["app/assets", { paths: () => [new Pathname(`${root}/${name}/app/assets`)] }],
              ]),
          },
        });
      const [first, last] = [engine("first"), engine("last")];
      const railties = [first, engine("bare"), last];
      const appWith = (railtiesOrder: unknown[]) =>
        Object.defineProperties(engine("app"), {
          config: { value: { railtiesOrder } },
          railties: {
            value: () => ({
              minus: (order: unknown[]) => railties.filter((railtie) => !order.includes(railtie)),
            }),
          },
          orderedRailties: { value: Application.prototype.orderedRailties },
        });
      const app = appWith([":all"]);
      const viteAssets = ViteAssets.reloadWith({ root, skipCompatibilityCheck: true });
      await viteAssets.prewarmConfig();

      const initializer = (Engine.instance() as Engine).initializers.find(
        ({ name }) => name === "vite_trails.engine_assets",
      )!;
      await initializer.run(app);

      const mainApp = `${root}/app/assets`;
      const paths = [mainApp, `${root}/last/app/assets`, `${root}/first/app/assets`];
      expect(Assets.paths).toEqual(paths);
      expect(JSON.parse(viteAssets.env()["TRAILS_ENGINE_ASSETS"])).toEqual({ paths });
      await initializer.run(app);
      const watched = viteAssets.config().watchedPaths();
      expect(watched.filter((path) => path === "last/app/assets/**{,/*/**}/*")).toHaveLength(1);
      expect(watched.filter((path) => path === "app/assets/**{,/*/**}/*")).toHaveLength(1);
      expect(viteAssets.config().watchAdditionalPaths).toEqual([]);

      await initializer.run(appWith([{ instance: () => first }, ":main_app", ":all"]));
      expect(Assets.paths).toEqual([
        `${root}/first/app/assets`,
        mainApp,
        `${root}/last/app/assets`,
      ]);
    } finally {
      Assets.paths = [];
      ViteAssets.reloadWith();
      FileUtils.rmRf(root);
    }
  });

  it("leaves the source directory vite.json names out of the load paths, and no other", async () => {
    const root = File.realpath(Dir.mktmpdir());
    try {
      for (const dir of ["config", "app/frontend", "app/packs", "app/models"])
        FileUtils.mkdirP(File.join(root, dir));
      File.write(
        File.join(root, "config/vite.json"),
        JSON.stringify({ all: { sourceCodeDir: "app/packs" } }),
      );
      const { Application } = await import("@blazetrails/trailties");
      await import("@blazetrails/trailties/trailties/action-controller");
      await import("../lib/index.js");
      const app = class extends Application {
        static {
          Application.register(this);
          this.config.setRoot(root);
          this.config.eagerLoad = false;
          this.config.logger = new Logger(null);
          this.config.cacheStore = "null-store";
        }
      };
      await app.instance().initializeBang();

      const paths = app.instance().config.paths().eagerLoad();
      expect(paths).toContain(File.join(root, "app/models"));
      expect(paths).toContain(File.join(root, "app/frontend"));
      expect(paths).not.toContain(File.join(root, "app/packs"));
    } finally {
      FileUtils.rmRf(root);
    }
  }, 60_000);
});

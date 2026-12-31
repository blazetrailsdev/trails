import { ActionController } from "@blazetrails/actionpack";
import { onLoad, TopLevel } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include, type Included } from "@blazetrails/ruby-compat/include";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Runtime } from "@blazetrails/rack";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { ViteAssets } from "@blazetrails/vite-assets";
import { AssetHelper, Assets } from "./assets.js";
import { TagHelpers } from "./tag-helpers.js";
import { ViteTrails } from "./vite-trails.js";

export class Engine extends TrailsEngine {
  static {
    ViteTrails.Engine = this;

    TrailsEngine.register(this, import.meta.url);

    /** @missingRailsArgs initializer — PERMANENT */
    this.initializer(
      "vite_trails.set_source",
      { before: "set_load_path" },
      async (app: Application) => {
        const config = await ViteAssets.prewarmConfig();
        const sourceDir = config.root.join(config.sourceCodeDir);
        app.config.javascriptPath = sourceDir
          .relativePathFrom(TopLevel.Trails!.root()!.join("app"))
          .toString();
      },
    );

    this.initializer("vite_trails.proxy", async (app: Application) => {
      if (await ViteAssets.isRunProxy())
        app.middleware.insertBefore(0, ViteAssets.DevServerProxy, { sslVerifyNone: true });
    });

    this.config.paths().add("lib/tasks", {
      with: `${import.meta.dirname}/tasks`,
      glob: `*${File.extname(import.meta.filename)}`,
    });

    this.initializer("vite_trails.helper", () => {
      onLoad("action_controller", () => {
        ActionController.Base.helper(TagHelpers);
        ActionController.Base.helper(AssetHelper);
      });

      onLoad("action_view", function (this: abstract new (...args: never[]) => unknown) {
        include(this, TagHelpers);
        include(this, AssetHelper);
      });
    });

    /** @noRailsEquivalent PERMANENT */
    this.initializer("vite_trails.engine_assets", async (app: Application) => {
      const { root, watchAdditionalPaths } = await ViteAssets.prewarmConfig();
      const engines = [...app.orderedRailties()]
        .reverse()
        .flat()
        .reverse()
        .filter((railtie) => railtie instanceof TrailsEngine && railtie !== app);
      Assets.enginePaths = (engines as TrailsEngine[])
        .flatMap((engine) => engine.paths().get("app/assets")!.paths().map(String))
        .filter((path) => File.isDirectory(path));
      ViteAssets.env()["TRAILS_ENGINE_ASSETS"] = JSON.stringify(Assets.enginePaths);
      for (const path of Assets.enginePaths)
        watchAdditionalPaths.push(`${new Pathname(path).relativePathFrom(root)}/**/*`);
    });

    this.initializer("vite_trails.assets", async (app: Application) => {
      if (ViteAssets.config().autoBuild || TopLevel.Trails!.env.isLocal())
        app.middleware.insertBefore(Runtime, Assets);
      else await Assets.loadDigestedPaths();
    });

    this.initializer("vite_trails.logger", () => {
      this.config.afterInitialize(() => {
        ViteAssets.instance().logger = TopLevel.Trails!.logger!;
      });
    });

    /**
     * @missingRailsCall require — PERMANENT
     * @missingRailsCall after_fork — PERMANENT
     * @missingRailsCall watch — PERMANENT
     */
    this.initializer("vite_trails.bootstrap", async () => {
      if (constDefined(TopLevel, "Trails::Server") || constDefined(TopLevel, "Trails::Console")) {
        await ViteAssets.bootstrap();
      }
    });
  }
}

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Base extends Included<typeof TagHelpers> {}
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Engine, null, "ViteTrails::Engine"]]);

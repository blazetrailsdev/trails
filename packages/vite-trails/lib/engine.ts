import { ActionController } from "@blazetrails/actionpack";
import { onLoad, TopLevel } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include } from "@blazetrails/ruby-compat/include";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { ViteAssets } from "@blazetrails/vite-assets";
import { TagHelpers } from "./tag-helpers.js";
import { ViteTrails } from "./vite-trails.js";

export class Engine extends TrailsEngine {
  static {
    ViteTrails.Engine = this;

    TrailsEngine.register(this, decodeURIComponent(new URL(".", import.meta.url).pathname));

    this.initializer("vite_trails.proxy", async (app: Application) => {
      await ViteAssets.prewarmConfig();
      if (await ViteAssets.isRunProxy())
        app.middleware.insertBefore(0, ViteAssets.DevServerProxy, { sslVerifyNone: true });
    });

    this.config.paths().add("lib/tasks", {
      with: decodeURIComponent(new URL("./tasks", import.meta.url).pathname),
      glob: `*${File.extname(decodeURIComponent(new URL(import.meta.url).pathname))}`,
    });

    this.initializer("vite_trails.helper", () => {
      onLoad("action_controller", () => {
        ActionController.Base.helper(TagHelpers);
      });

      onLoad("action_view", function (this: abstract new (...args: never[]) => unknown) {
        include(this, TagHelpers);
      });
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

    this.initializer("vite_trails.set_source", async (app: Application) => {
      const config = ViteAssets.config();
      const sourceDir = config.root.join(config.sourceCodeDir);
      app.config.javascriptPath = sourceDir
        .relativePathFrom(TopLevel.Trails!.root()!.join("app"))
        .toString();
    });
  }
}

type ViteTagHelpers = typeof TagHelpers;

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `include(ActionView::Base, ViteTrails::TagHelpers)` in the `vite_trails.helper` initializer; the merge is how it surfaces on the type side.
  interface Base extends ViteTagHelpers {}
}

import { TopLevel } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Config as ViteAssetsConfig } from "@blazetrails/vite-assets";
import "@blazetrails/trailties";
import { Assets } from "./assets.js";
import { ViteTrails } from "./vite-trails.js";

export const Config = {
  /** @internal */
  configDefaults(this: typeof ViteAssetsConfig): Record<string, unknown> {
    const assetHost = (
      TopLevel.Trails!.application as
        { config?: { actionController?: { assetHost?: unknown } | null } | null } | null | undefined
    )?.config?.actionController?.assetHost;
    return rbCallSuper(this, Config.configDefaults, {
      assetHost: typeof assetHost === "function" ? null : assetHost,
      mode: String(TopLevel.Trails!.env),
      root: TopLevel.Trails!.root() || Dir.pwd(),
    }) as Record<string, unknown>;
  },
};

/** @noRailsEquivalent PERMANENT */
const EngineAssets = {
  knownManifestPaths(this: ViteAssetsConfig): Pathname[] {
    return [
      ...(rbCallSuper(this, EngineAssets.knownManifestPaths) as Pathname[]),
      this.buildOutputDir().join(".vite/manifest-html.json"),
    ];
  },

  watchedPaths(this: ViteAssetsConfig): readonly string[] {
    const paths = rbCallSuper(this, EngineAssets.watchedPaths) as readonly string[];
    const enginePaths = Assets.paths
      .map((path) => new Pathname(path).relativePathFrom(this.root).toString())
      .filter((path) => path !== "app/assets");
    if (enginePaths.length === 0) return paths;
    return Object.freeze([
      ...paths,
      ...enginePaths.map((path) => `${path}/**/*`),
      "config/{application,environments/*}.{js,ts}",
    ]);
  },
};

ViteTrails.Config = Config;

prepend({ prototype: ViteAssetsConfig }, Config);
prepend(ViteAssetsConfig, EngineAssets);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Config, null, "ViteTrails::Config"]]);

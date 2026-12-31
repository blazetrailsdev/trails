import { TopLevel } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Builder, Config as ViteAssetsConfig } from "@blazetrails/vite-assets";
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

const watchedFiles = new WeakMap<ViteAssetsConfig, readonly string[]>();

/** @noRailsEquivalent PERMANENT */
async function filesIn(base: string, ancestors: string[] = []): Promise<string[]> {
  if (!(await File.isDirectoryAsync(base))) return [];
  const real = await File.realpathAsync(base);
  if (ancestors.includes(real)) return [];
  const files: string[] = [];
  for (const name of await Dir.globAsync("*", 0, { base })) {
    const path = File.join(base, name);
    if (await File.isFileAsync(path)) files.push(path);
    else files.push(...(await filesIn(path, [...ancestors, real])));
  }
  return files;
}

/** @noRailsEquivalent PERMANENT */
const EngineAssets = {
  knownManifestPaths(this: ViteAssetsConfig): Pathname[] {
    return [
      ...(rbCallSuper(this, EngineAssets.knownManifestPaths) as Pathname[]),
      this.buildOutputDir().join(".vite/manifest-html.json"),
    ];
  },

  watchedPaths(this: ViteAssetsConfig): readonly string[] {
    return (
      watchedFiles.get(this) ?? (rbCallSuper(this, EngineAssets.watchedPaths) as readonly string[])
    );
  },
};

/** @noRailsEquivalent PERMANENT */
const EngineAssetsBuilder = {
  async watchedFilesDigest(this: Builder): Promise<string> {
    const lastDigestAt = this["_lastDigestAt"];
    if (lastDigestAt === undefined || Date.now() - lastDigestAt >= 1000) {
      const config = this["config"]();
      watchedFiles.delete(config);
      if (Assets.paths.length > 0) {
        const root = File.expandPath(config.root.toString());
        const patterns = [...config.watchedPaths(), "config/{application,environments/*}.{js,ts}"];
        const files = new Set<string>();
        for (const pattern of patterns)
          for (const file of await Dir.globAsync(pattern, 0, { base: root }))
            files.add(File.expandPath(file, root));
        for (const path of Assets.paths)
          for (const file of await filesIn(path)) files.add(File.expandPath(file));
        watchedFiles.set(
          config,
          [...files].map((file) =>
            new Pathname(file)
              .relativePathFrom(root)
              .toString()
              .replace(/[\\*?[\]{}]/g, "\\$&"),
          ),
        );
      }
    }
    return rbCallSuper(this, EngineAssetsBuilder.watchedFilesDigest) as Promise<string>;
  },
};

ViteTrails.Config = Config;

prepend({ prototype: ViteAssetsConfig }, Config);
prepend(ViteAssetsConfig, EngineAssets);
prepend(Builder, EngineAssetsBuilder);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Config, null, "ViteTrails::Config"]]);

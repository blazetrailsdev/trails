import type { Mapper } from "@blazetrails/actionpack";
import type { RackApp } from "@blazetrails/rack";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { rbRequireLoaded } from "@blazetrails/ruby-compat/load";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";
import { Engine } from "../engine.js";
import { Flipper } from "../flipper.js";
import type { MemoizerOptions } from "../middleware/memoizer.js";

if (
  (ENV["FLIPPER_CLOUD_TOKEN"] != null && (ENV["FLIPPER_CLOUD_SYNC_SECRET"] ?? "") !== "") ||
  (!Trails.application!.config.flipper.testHelp &&
    Flipper.namedConfigurations().some((named) => named.cloudWebhookPath() != null))
) {
  await import("../cloud.js");
}

Trails.application!.routes().draw(function (this: Mapper) {
  const cloudMounts: [path: string, cloudApp: RackApp][] = [];

  if (ENV["FLIPPER_CLOUD_TOKEN"] != null && (ENV["FLIPPER_CLOUD_SYNC_SECRET"] ?? "") !== "") {
    rbRequireLoaded("flipper/cloud");
    const config = Trails.application!.config.flipper;

    const cloudApp = Flipper.Cloud!.app(null, {
      envKey: config.envKey,
      memoizerOptions: { preload: config.preload as MemoizerOptions["preload"] },
    });

    cloudMounts.push([config.cloudPath, cloudApp]);
  }

  if (!Trails.application!.config.flipper.testHelp) {
    for (const named of Flipper.namedConfigurations()) {
      const path = named.cloudWebhookPath();
      if (path == null) continue;

      rbRequireLoaded("flipper/cloud");
      const cloudApp = Flipper.Cloud!.app(Flipper.named(named.name), {
        envKey: named.envKey,
        memoizerOptions: { preload: named.preload as MemoizerOptions["preload"] },
      });
      cloudMounts.push([path, cloudApp]);
    }
  }

  for (const [path, cloudApp] of sortBy(
    cloudMounts,
    ([path]) => -Engine.normalizeCloudPath(path).length,
  )) {
    this.mount(cloudApp, null, { at: path });
  }
});

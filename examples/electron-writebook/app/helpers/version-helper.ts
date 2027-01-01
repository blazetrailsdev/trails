import type { SafeBuffer } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const VersionHelper = {
  versionBadge(this: ViewHost): SafeBuffer {
    return this.tag().span(Trails.application.config.appVersion, {
      class: "product__version-badge",
    });
  },
};

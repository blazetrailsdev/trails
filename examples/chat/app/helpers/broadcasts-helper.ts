import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const BroadcastsHelper = {
  broadcastImageTag(this: ViewHost, image: unknown, options: Record<string, unknown>): SafeBuffer {
    return this.imageTag(BroadcastsHelper.broadcastImagePath.call(this, image), options);
  },

  broadcastImagePath(this: ViewHost, image: unknown): string {
    if (typeof image === "string") {
      return (this.imagePath as (s: string) => string)(image);
    } else {
      return (this.polymorphicUrl as (r: unknown, o: object) => string)(image, { onlyPath: true });
    }
  },
};

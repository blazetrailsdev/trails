import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const BroadcastsHelper = {
  async broadcastImageTag(
    this: ViewHost & { broadcastImagePath(image: unknown): Promise<string> },
    image: unknown,
    options: Record<string, unknown>,
  ): Promise<SafeBuffer> {
    return this.imageTag(await this.broadcastImagePath(image), options);
  },

  async broadcastImagePath(this: ViewHost, image: unknown): Promise<string> {
    if (typeof image === "string") {
      return await this.viteAssetPath(`images/${image}`);
    } else {
      return (this.polymorphicUrl as (r: unknown, o: object) => string)(image, { onlyPath: true });
    }
  },
};

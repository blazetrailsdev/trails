import type { SafeBuffer } from "@blazetrails/activesupport";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import type { ViewHost } from "../../../lib/trails-ext/view-host.ts";

const AVATAR_COLORS = Object.freeze(
  "#AF2E1B #CC6324 #3B4B59 #BFA07A #ED8008 #ED3F1C #BF1B1B #736B1E #D07B53 #736356 #AD1D1D #BF7C2A #C09C6F #698F9C #7C956B #5D618F #3B3633 #67695E".split(
    " ",
  ),
);

export const AvatarsHelper = {
  AVATAR_COLORS,

  avatarBackgroundColor(user: { toParam(): string | null }): string {
    return AVATAR_COLORS[Zlib.crc32(user.toParam()!) % AVATAR_COLORS.length];
  },

  avatarTag(
    this: ViewHost,
    user: { title(): string },
    options: Record<string, unknown> = {},
  ): Promise<SafeBuffer> {
    return this.linkTo(
      (this.userPath as (u: unknown) => string)(user),
      { title: user.title(), class: "btn avatar", data: { turboFrame: "_top" } },
      null,
      () =>
        this.imageTag((this.freshUserAvatarPath as (u: unknown) => string)(user), {
          aria: { hidden: "true" },
          size: 48,
          ...options,
        }),
    );
  },
};

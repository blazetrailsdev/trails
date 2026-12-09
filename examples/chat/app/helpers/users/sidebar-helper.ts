import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../../lib/trails-ext/view-host.ts";

export const SidebarHelper = {
  sidebarTurboFrameTag(
    this: ViewHost,
    { src = null }: { src?: string | null } = {},
    block?: () => unknown,
  ): SafeBuffer {
    return (this.turboFrameTag as (...a: unknown[]) => SafeBuffer)(
      "user_sidebar",
      {
        src,
        target: "_top",
        data: {
          turboPermanent: true,
          controller: "rooms-list read-rooms turbo-frame",
          roomsListUnreadClass: "unread",
          action: htmlSafe(
            "presence:present@window->rooms-list#read read-rooms:read->rooms-list#read turbo:frame-load->rooms-list#loaded refresh-room:visible@window->turbo-frame#reload",
          ),
        },
      },
      ...(block === undefined ? [] : [block]),
    );
  },
};

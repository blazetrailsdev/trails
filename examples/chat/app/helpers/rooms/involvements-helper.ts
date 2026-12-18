import { type SafeBuffer } from "@blazetrails/activesupport";
import { safeJoin } from "@blazetrails/actionview";
import type { Room } from "../../models/room.ts";
import type { ViewHost } from "../../../lib/trails-ext/view-host.ts";

const HUMANIZE_INVOLVEMENT: Readonly<Record<string, string>> = Object.freeze({
  mentions: "Notifying about @ mentions",
  everything: "Notifying about all messages",
  nothing: "Notifications are off",
  invisible: "Notifications are off and room invisible in sidebar",
});

const SHARED_INVOLVEMENT_ORDER = Object.freeze(["mentions", "everything", "nothing", "invisible"]);
const DIRECT_INVOLVEMENT_ORDER = Object.freeze(["everything", "nothing"]);

type Host = ViewHost & { roomInvolvementPath(room: Room, options?: object): string };

export const InvolvementsHelper = {
  turboFrameForInvolvementTag(this: Host, room: Room, block?: () => unknown): SafeBuffer {
    return (this.turboFrameTag as (...a: unknown[]) => SafeBuffer)(
      this.domId(room, "involvement"),
      {
        data: {
          controller: "turbo-frame",
          action: "notifications:ready@window->turbo-frame#load",
          turboFrameUrlParam: this.roomInvolvementPath(room),
        },
      },
      ...(block === undefined ? [] : [block]),
    );
  },

  async buttonToChangeInvolvement(
    this: Host,
    room: Room,
    involvement: string,
  ): Promise<SafeBuffer> {
    return await this.buttonTo(
      this.roomInvolvementPath(room, {
        involvement: InvolvementsHelper.nextInvolvementFor(room, { involvement }),
      }),
      {
        method: "put",
        role: "checkbox",
        aria: { checked: true, labelledby: this.domId(room, "involvement_label") },
        tabindex: 0,
        class: `btn ${involvement}`,
      },
      null,
      async () =>
        safeJoin([
          await this.viteImageTag(`images/notification-bell-${involvement}.svg`, {
            aria: { hidden: "true" },
            size: 20,
          }),
          this.tag().span(HUMANIZE_INVOLVEMENT[involvement], {
            class: "for-screen-reader",
            id: this.domId(room, "involvement_label"),
          }),
        ]),
    );
  },

  /** @internal */
  nextInvolvementFor(room: Room, { involvement }: { involvement: string }): string {
    if (room.isDirect()) {
      return (
        DIRECT_INVOLVEMENT_ORDER[DIRECT_INVOLVEMENT_ORDER.indexOf(involvement) + 1] ??
        DIRECT_INVOLVEMENT_ORDER[0]
      );
    } else {
      return (
        SHARED_INVOLVEMENT_ORDER[SHARED_INVOLVEMENT_ORDER.indexOf(involvement) + 1] ??
        SHARED_INVOLVEMENT_ORDER[0]
      );
    }
  },
};

import type { FormBuilder } from "@blazetrails/actionview";
import { presence, type SafeBuffer } from "@blazetrails/activesupport";
import { safeJoin } from "@blazetrails/actionview";
import { toSentence } from "@blazetrails/activesupport/core-ext/array/conversions";
import { Current } from "../models/current.ts";
import { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";
import type { User } from "../models/user.ts";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";
import { DropTargetHelper } from "./drop-target-helper.ts";

type Host = ViewHost & {
  room: Room;
  roomPath(room: Room): string;
  roomUrl(room: Room): string;
  roomMessagesPath(room: Room): string;
  rootPath(): string;
  lastRoomVisited(): Promise<Room | null>;
  linkBackTo(destination: string): SafeBuffer;
  buttonTag(options: object, block: () => unknown): SafeBuffer;
  roomDisplayName(room: Room): Promise<string | null>;
};

export const RoomsHelper = {
  linkToRoom(
    this: Host,
    room: Room,
    attributes: Record<string, unknown> = {},
    block?: () => unknown,
  ): SafeBuffer {
    const { data, ...rest } = attributes as { data?: Record<string, unknown> };
    return this.linkTo(
      this.roomPath(room),
      {
        ...rest,
        data: {
          roomsListTarget: "room",
          roomId: room.id,
          badgeDotTarget: "unread",
          sortedListTarget: "item",
          ...(data ?? {}),
        },
      },
      null,
      block,
    );
  },

  linkToEditRoom(this: Host, _room: Room, block?: () => unknown): SafeBuffer {
    return this.linkTo(
      [Symbol.for("edit"), this.room],
      {
        class: "btn",
        style: `view-transition-name: edit-room-${this.room.id}`,
        data: { roomId: this.room.id },
      },
      null,
      block,
    );
  },

  async linkBackToLastRoomVisited(this: Host): Promise<SafeBuffer> {
    const lastRoom = await this.lastRoomVisited();
    if (lastRoom) {
      return this.linkBackTo(this.roomPath(lastRoom));
    } else {
      return this.linkBackTo(this.rootPath());
    }
  },

  async buttonToDeleteRoom(
    this: Host,
    room: Room,
    { url = null }: { url?: string | null } = {},
  ): Promise<SafeBuffer> {
    return await this.buttonTo(
      url ?? this.roomUrl(room),
      {
        method: "delete",
        class: "btn btn--negative max-width",
        aria: { label: `Delete ${room.name}` },
        data: {
          turboConfirm:
            "Are you sure you want to delete this room and all messages in it? This can’t be undone.",
        },
      },
      null,
      async () =>
        safeJoin([
          await this.viteImageTag("images/trash.svg", { aria: { hidden: "true" }, size: 20 }),
          this.tag().span(await this.roomDisplayName(room), { class: "overflow-ellipsis" }),
        ]),
    );
  },

  buttonToJumpToNewestMessage(this: Host): Promise<SafeBuffer> {
    return this.tag().button(
      {
        class: "message-area__return-to-latest btn",
        data: { action: "messages#returnToLatest", messagesTarget: "latest" },
        hidden: true,
      },
      async () =>
        safeJoin([
          await this.viteImageTag("images/arrow-down.svg", { aria: { hidden: "true" }, size: 20 }),
          this.tag().span("Jump to newest message", { class: "for-screen-reader" }),
        ]),
    );
  },

  submitRoomButtonTag(this: Host): SafeBuffer {
    return this.buttonTag(
      { class: "btn btn--reversed txt-large center", type: "submit" },
      async () =>
        safeJoin([
          await this.viteImageTag("images/check.svg", { aria: { hidden: "true" }, size: 20 }),
          this.tag().span("Save", { class: "for-screen-reader" }),
        ]),
    );
  },

  composerFormTag(this: Host, room: Room, block?: (form: FormBuilder) => unknown) {
    return this.formWith(
      {
        model: new Message(),
        url: this.roomMessagesPath(room),
        id: "composer",
        class: "margin-block flex-item-grow contain",
        data: RoomsHelper.composerDataOptions.call(this, room),
      },
      block,
    );
  },

  async roomDisplayName(
    room: Room,
    { forUser = Current.user ?? null }: { forUser?: User | null } = {},
  ): Promise<string | null> {
    if (room.isDirect()) {
      return (
        presence(toSentence((await room.users.without(forUser).pluck("name")) as string[])) ??
        forUser?.name ??
        null
      );
    } else {
      return room.name;
    }
  },

  /** @internal */
  composerDataOptions(room: Room): Record<string, unknown> {
    return {
      controller: "composer drop-target",
      action: RoomsHelper.composerDataActions(),
      composerMessagesOutlet: "#message-area",
      composerToolbarClass: "composer--rich-text",
      composerRoomIdValue: room.id,
    };
  },

  /** @internal */
  composerDataActions(): string {
    const dragAndDropActions = "drop-target:drop@window->composer#dropFiles";

    const attachmentActions =
      "lexxy:file-accept->composer#preventAttachment refresh-room:online@window->composer#online";

    const remainingActions =
      "typing-notifications#stop paste->composer#pasteFiles turbo:submit-end->composer#submitEnd refresh-room:offline@window->composer#offline";

    return [
      DropTargetHelper.dropTargetActions(),
      dragAndDropActions,
      attachmentActions,
      remainingActions,
    ].join(" ");
  },
};

import { HTML5 } from "@blazetrails/html-sanitizer";
import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { safeJoin } from "@blazetrails/actionview";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Trails } from "@blazetrails/trailties";
import { isAllEmoji } from "../../lib/trails-ext/string.ts";
import type { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";
import type { Sound } from "../models/sound.ts";
import type { User } from "../models/user.ts";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";
import {
  ContentFilters,
  EDITOR_FORMATTING_ATTRIBUTES,
  EDITOR_FORMATTING_TAGS,
} from "./content-filters.ts";
import { DropTargetHelper } from "./drop-target-helper.ts";
import { AttachmentPresentation } from "./messages/attachment-presentation.ts";

type SafeList = { allowedTags: Iterable<string>; allowedAttributes: Iterable<string> };

const AUTO_LINK_ALLOWED_TAGS = Object.freeze([
  ...(HTML5.SafeListSanitizer as unknown as SafeList).allowedTags,
  ...EDITOR_FORMATTING_TAGS,
]);
const AUTO_LINK_ALLOWED_ATTRIBUTES = Object.freeze([
  ...(HTML5.SafeListSanitizer as unknown as SafeList).allowedAttributes,
  ...EDITOR_FORMATTING_ATTRIBUTES,
]);

const LINKABLE_TEXT = /:|@|www\./i;

type Host = ViewHost & {
  roomMessagesUrl(room: Room): string;
  roomRefreshUrl(room: Room): string;
  localDatetimeTag(datetime: unknown, attributes?: Record<string, unknown>): SafeBuffer;
  autoLink(text: string, options: object): string;
  h(value: unknown): string;
};

export const MessagesHelper = {
  AUTO_LINK_ALLOWED_TAGS,
  AUTO_LINK_ALLOWED_ATTRIBUTES,
  LINKABLE_TEXT,

  messageAreaTag(this: Host, room: Room, block?: () => unknown): SafeBuffer {
    return this.tag().div(
      {
        id: "message-area",
        class: "message-area",
        contents: true,
        data: {
          controller: "messages presence drop-target",
          action: [
            MessagesHelper.messagesActions.call(this),
            DropTargetHelper.dropTargetActions(),
            MessagesHelper.presenceActions.call(this),
          ].join(" "),
          messagesFirstOfDayClass: "message--first-of-day",
          messagesFormattedClass: "message--formatted",
          messagesMeClass: "message--me",
          messagesMentionedClass: "message--mentioned",
          messagesThreadedClass: "message--threaded",
          messagesPageUrlValue: this.roomMessagesUrl(room),
        },
      },
      block,
    );
  },

  messagesTag(this: Host, room: Room, block?: () => unknown): SafeBuffer {
    return this.tag().div(
      {
        id: this.domId(room, "messages"),
        class: "messages",
        data: {
          controller: "maintain-scroll refresh-room",
          action: [
            MessagesHelper.maintainScrollActions.call(this),
            MessagesHelper.refreshRoomActions.call(this),
          ].join(" "),
          messagesTarget: "messages",
          refreshRoomLoadedAtValue: room.updated_at.toFs("epoch"),
          refreshRoomUrlValue: this.roomRefreshUrl(room),
        },
      },
      block,
    );
  },

  /** @missingRailsArgs all_emoji? — PERMANENT */
  async messageTag(this: Host, message: Message, block?: () => unknown): Promise<SafeBuffer> {
    try {
      const messageTimestampMilliseconds = message.created_at.toFs("epoch");

      return await this.tag().div(
        {
          id: this.domId(message),
          class: `message ${isAllEmoji(await message.plainTextBody()) ? "message--emoji" : ""}`,
          data: {
            controller: "reply",
            userId: message.creator_id,
            messageId: message.id,
            clientMessageId: message.client_message_id,
            messageTimestamp: messageTimestampMilliseconds,
            messageUpdatedAt: message.updated_at.toFs("epoch"),
            sortValue: messageTimestampMilliseconds,
            messagesTarget: "message",
            searchResultsTarget: "message",
            refreshRoomTarget: "message",
            replyComposerOutlet: "#composer",
          },
        },
        block,
      );
    } catch (e) {
      const error = e as Error;
      Trails.logger?.error(
        `Exception while rendering message ${message.constructor.name}#${message.id}, failed with: ${error.constructor.name} \`${error.message}\``,
      );

      return await this.render("messages/unrenderable");
    }
  },

  messageTimestamp(
    this: Host,
    message: Message,
    attributes: Record<string, unknown> = {},
  ): SafeBuffer {
    return this.localDatetimeTag(message.created_at, attributes);
  },

  async messagePresentation(this: Host, message: Message): Promise<SafeBuffer | string> {
    try {
      switch (String(await message.contentType())) {
        case "attachment":
          return (await MessagesHelper.messageAttachmentPresentation.call(this, message)) ?? "";
        case "sound":
          return await MessagesHelper.messageSoundPresentation.call(this, message);
        default:
          return MessagesHelper.autoLinkText.call(
            this,
            this.h(
              await (
                await ContentFilters.TextMessagePresentationFilters.apply(
                  (await message.body).body!,
                )
              ).toString(),
            ),
          );
      }
    } catch (e) {
      const error = e as Error;
      Trails.logger?.error(
        `Exception while generating message representation for ${message.constructor.name}#${message.id}, failed with: ${error.constructor.name} \`${error.message}\``,
      );

      return "";
    }
  },

  /** @internal */
  autoLinkText(this: Host, html: string): SafeBuffer {
    const fragment = Nokogiri.HTML5.fragment(
      String(
        this.sanitize(html, {
          tags: AUTO_LINK_ALLOWED_TAGS,
          attributes: AUTO_LINK_ALLOWED_ATTRIBUTES,
        }),
      ),
    );

    for (const node of fragment.xpath(".//text()[not(ancestor::a)]")) {
      if (LINKABLE_TEXT.test(node.text()!)) {
        const text = node.toHtml();
        const linked = this.autoLink(text, { html: { target: "_blank" } });
        if (linked !== text) node.replace(Nokogiri.HTML5.fragment(linked));
      }
    }

    return htmlSafe(fragment.toHtml({ preserveNewline: true } as never));
  },

  /** @internal */
  messagesActions(): string {
    return "turbo:before-stream-render@document->messages#beforeStreamRender keydown.up@document->messages#editMyLastMessage";
  },

  /** @internal */
  maintainScrollActions(): string {
    return "turbo:before-stream-render@document->maintain-scroll#beforeStreamRender";
  },

  /** @internal */
  refreshRoomActions(): string {
    return "visibilitychange@document->refresh-room#visibilityChanged online@window->refresh-room#online";
  },

  /** @internal */
  presenceActions(): string {
    return "visibilitychange@document->presence#visibilityChanged";
  },

  /** @internal */
  async messageAttachmentPresentation(this: Host, message: Message): Promise<SafeBuffer | null> {
    return await new AttachmentPresentation(message, { context: this as never }).render();
  },

  /**
   * @internal
   * @missingRailsArgs div — PERMANENT
   */
  async messageSoundPresentation(this: Host, message: Message): Promise<SafeBuffer> {
    const sound = (await message.sound())!;

    return this.tag().div(
      {
        class: "sound",
        data: {
          controller: "sound",
          action: "messages:play->sound#play",
          soundUrlValue: await this.viteAssetPath(`sounds/${sound.assetPath}`),
        },
      },
      async () =>
        safeJoin([
          MessagesHelper.playButton.call(this),
          sound.image
            ? await MessagesHelper.soundImageTag.call(this, sound.image)
            : (sound.text ?? ""),
        ]),
    );
  },

  /** @internal */
  playButton(this: Host): SafeBuffer {
    return this.tag().button("🔊", { class: "btn btn--plain", data: { action: "sound#play" } });
  },

  /** @internal */
  async soundImageTag(this: Host, image: NonNullable<Sound["image"]>): Promise<SafeBuffer> {
    return await this.viteImageTag(`images/${image.assetPath}`, {
      width: image.width,
      height: image.height,
      class: "align--middle",
    });
  },

  /** @internal */
  messageAuthorTitle(author: User): string {
    return [author.name, author.bio]
      .filter((x) => x != null && String(x).trim() !== "")
      .join(" – ");
  },
};

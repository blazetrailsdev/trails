import { ActionText } from "@blazetrails/actiontext";
import { Fragment } from "@blazetrails/actiontext/fragment";
import { RichText } from "@blazetrails/actiontext/rich-text";
import { loadSerializedAttributes } from "@blazetrails/activerecord";
import type { SafeBuffer } from "@blazetrails/activesupport";
import type { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const RichTextHelper = {
  richTextDataActions(): string {
    return "lexxy:change->typing-notifications#start keydown->composer#submitByKeyboard:capture";
  },

  mentionPromptTag(this: ViewHost, room: Room): SafeBuffer {
    return this.tag().lexxy_prompt({
      trigger: "@",
      name: "mention",
      src: (this.autocompletableUsersPath as (o: object) => string)({ room_id: room.id }),
      "remote-filtering": true,
      "empty-results": "No matches",
    });
  },

  async editableBody(this: ViewHost, message: Message): Promise<RichText> {
    const body = await message.body;
    const fragment = Fragment.wrap(
      (body as RichText & { bodyBeforeTypeCast: unknown }).bodyBeforeTypeCast,
    );

    const transformed = await fragment.replace(ActionText.Attachment!.tagName, async (node) => {
      const attachment = await ActionText.Attachment!.fromNode(node);

      node.set(
        "content-type",
        (attachment.attachable as { attachableContentType(): string }).attachableContentType(),
      );
      node.set(
        "content",
        String(
          await (this.renderActionTextAttachment as (a: unknown) => Promise<SafeBuffer>)(
            attachment,
          ),
        ),
      );
      return node;
    });

    const richText = new RichText({ body: transformed.toHtml() });
    await loadSerializedAttributes(richText);
    return richText;
  },
};

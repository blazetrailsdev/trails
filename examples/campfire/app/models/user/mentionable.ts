import { Attachable } from "@blazetrails/actiontext";
import { include } from "@blazetrails/ruby-compat";
import type { User } from "../user.ts";

export const MENTION_CONTENT_TYPE = "application/vnd.campfire.mention";

export const Mentionable = {
  MENTION_CONTENT_TYPE,

  attachableContentType(): string {
    return MENTION_CONTENT_TYPE;
  },

  toAttachablePartialPath(): string {
    return "users/mention";
  },

  // How a mention appears inside the editor, matching the prompt's editor template.
  toEditorContentAttachmentPartialPath(): string {
    return "users/mention";
  },

  attachablePlainTextRepresentation(this: User, _caption: unknown): string {
    return `@${this.name}`;
  },
};

include(Mentionable, Attachable);

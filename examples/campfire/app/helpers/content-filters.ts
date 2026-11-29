import { Filters } from "../../lib/trails-ext/filters.ts";
import { RemoveSoloUnfurledLinkText } from "./content-filters/remove-solo-unfurled-link-text.ts";
import { SanitizeAttributes } from "./content-filters/sanitize-attributes.ts";
import { SanitizeTags } from "./content-filters/sanitize-tags.ts";
import {
  EDITOR_FORMATTING_ATTRIBUTES,
  EDITOR_FORMATTING_TAGS,
} from "./content-filters/editor-formatting.ts";

export const ContentFilters = {
  EDITOR_FORMATTING_TAGS,
  EDITOR_FORMATTING_ATTRIBUTES,
  TextMessagePresentationFilters: new Filters(
    RemoveSoloUnfurledLinkText,
    SanitizeTags,
    SanitizeAttributes,
  ),
  RemoveSoloUnfurledLinkText,
  SanitizeTags,
  SanitizeAttributes,
};

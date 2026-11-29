import { Filters } from "../../lib/trails-ext/filters.ts";
import { RemoveSoloUnfurledLinkText } from "./content-filters/remove-solo-unfurled-link-text.ts";
import { SanitizeAttributes } from "./content-filters/sanitize-attributes.ts";
import { SanitizeTags } from "./content-filters/sanitize-tags.ts";

export const EDITOR_FORMATTING_TAGS = Object.freeze([
  "s",
  "u",
  "mark",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
]);
export const EDITOR_FORMATTING_ATTRIBUTES = Object.freeze(["data-language"]);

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

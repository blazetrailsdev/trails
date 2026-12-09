import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper";
import { Trails } from "@blazetrails/trailties";
import { ContentFilters } from "../../app/helpers/content-filters.ts";

Trails.application.config.toPrepare(() => {
  const defaults = new (class extends ContentHelper {})();

  ContentHelper.allowedTags = new Set([
    ...(ContentHelper.allowedTags ?? defaults.sanitizerAllowedTags()),
    ...ContentFilters.EDITOR_FORMATTING_TAGS,
  ]);
  ContentHelper.allowedAttributes = new Set([
    ...(ContentHelper.allowedAttributes ?? defaults.sanitizerAllowedAttributes()),
    ...ContentFilters.EDITOR_FORMATTING_ATTRIBUTES,
  ]);
});

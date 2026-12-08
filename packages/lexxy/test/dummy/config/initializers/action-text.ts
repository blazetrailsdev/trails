import { Trails } from "@blazetrails/trailties";
import { Attachment } from "@blazetrails/actiontext/attachment.js";
import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper.js";

type SanitizerClass = { allowedTags: Set<string>; allowedAttributes: Set<string> };

Trails.application!.config.toPrepare(() => {
  const sanitizerClass = ContentHelper.sanitizer.constructor as unknown as SanitizerClass;
  ContentHelper.allowedTags = [
    ...(ContentHelper.allowedTags ?? sanitizerClass.allowedTags),
    Attachment.tagName,
    "figure",
    "figcaption",
    "bc-mention",
  ];
  ContentHelper.allowedAttributes = [
    ...(ContentHelper.allowedAttributes ?? sanitizerClass.allowedAttributes),
    ...Attachment.ATTRIBUTES,
    "gid",
  ];
});

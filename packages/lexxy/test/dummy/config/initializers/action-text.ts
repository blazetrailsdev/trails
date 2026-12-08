import { Trails } from "@blazetrails/trailties";
import { ActionText } from "@blazetrails/actiontext";

type SanitizerClass = { allowedTags: Set<string>; allowedAttributes: Set<string> };

Trails.application!.config.toPrepare(() => {
  const ContentHelper = ActionText.ContentHelper!;
  const Attachment = ActionText.Attachment!;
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

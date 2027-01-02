import { Trails } from "@blazetrails/trailties";
import { ActionText } from "@blazetrails/actiontext";

type SanitizerClass = {
  allowedTags: Iterable<string> | null;
  allowedAttributes: Iterable<string> | null;
};

Trails.application!.config.toPrepare(() => {
  const sanitizerClass = ActionText.ContentHelper!.sanitizer
    .constructor as unknown as SanitizerClass;
  ActionText.ContentHelper!.allowedTags = [
    ...sanitizerClass.allowedTags!,
    ActionText.Attachment!.tagName,
    "figure",
    "figcaption",
    "bc-mention",
  ];
  ActionText.ContentHelper!.allowedAttributes = [
    ...sanitizerClass.allowedAttributes!,
    ...ActionText.Attachment!.ATTRIBUTES,
    "gid",
  ];
});

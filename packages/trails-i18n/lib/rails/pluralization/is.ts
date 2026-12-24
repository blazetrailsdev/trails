import { Icelandic } from "../../pluralization.js";

export const is: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":other"], rule: Icelandic.rule() } },
};

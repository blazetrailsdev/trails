import { Slovenian } from "../../pluralization.js";

export const sl: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":two", ":few", ":other"], rule: Slovenian.rule() } },
};

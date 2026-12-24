import { Latvian } from "../../pluralization.js";

export const lv: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":other"], rule: Latvian.rule() } },
};

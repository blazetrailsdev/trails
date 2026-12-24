import { Lithuanian } from "../../pluralization.js";

export const lt: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":few", ":other"], rule: Lithuanian.rule() } },
};

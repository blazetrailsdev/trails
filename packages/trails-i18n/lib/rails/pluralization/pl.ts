import { Polish } from "../../pluralization.js";

export const pl: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":few", ":many", ":other"], rule: Polish.rule() } },
};

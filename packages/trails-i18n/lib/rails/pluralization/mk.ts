import { Macedonian } from "../../pluralization.js";

export const mk: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":other"], rule: Macedonian.rule() } },
};

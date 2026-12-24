import { Arabic } from "../../pluralization.js";

export const ar: Record<string, unknown> = {
  i18n: {
    plural: { keys: [":zero", ":one", ":two", ":few", ":many", ":other"], rule: Arabic.rule() },
  },
};

import { Welsh } from "../../pluralization.js";

export const cy: Record<string, unknown> = {
  i18n: {
    plural: { keys: [":zero", ":one", ":two", ":few", ":many", ":other"], rule: Welsh.rule() },
  },
};

import { Lithuanian } from "../../pluralization.js";

export const lt: Record<string, unknown> = {
  i18n: {
    plural: {
      keys: [Symbol.for("one"), Symbol.for("few"), Symbol.for("other")],
      rule: Lithuanian.rule(),
    },
  },
};

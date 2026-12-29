import { Polish } from "../../pluralization.js";

export const pl: Record<string, unknown> = {
  i18n: {
    plural: {
      keys: [Symbol.for("one"), Symbol.for("few"), Symbol.for("many"), Symbol.for("other")],
      rule: Polish.rule(),
    },
  },
};

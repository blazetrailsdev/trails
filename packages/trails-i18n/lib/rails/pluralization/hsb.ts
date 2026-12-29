import { UpperSorbian } from "../../pluralization.js";

export const hsb: Record<string, unknown> = {
  i18n: {
    plural: {
      keys: [Symbol.for("one"), Symbol.for("two"), Symbol.for("few"), Symbol.for("other")],
      rule: UpperSorbian.rule(),
    },
  },
};

import { ScottishGaelic } from "../../pluralization.js";

export const gd: Record<string, unknown> = {
  i18n: {
    plural: {
      keys: [Symbol.for("one"), Symbol.for("two"), Symbol.for("few"), Symbol.for("other")],
      rule: ScottishGaelic.rule(),
    },
  },
};

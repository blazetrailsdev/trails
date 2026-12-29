import { Arabic } from "../../pluralization.js";

export const ar: Record<string, unknown> = {
  i18n: {
    plural: {
      keys: [
        Symbol.for("zero"),
        Symbol.for("one"),
        Symbol.for("two"),
        Symbol.for("few"),
        Symbol.for("many"),
        Symbol.for("other"),
      ],
      rule: Arabic.rule(),
    },
  },
};

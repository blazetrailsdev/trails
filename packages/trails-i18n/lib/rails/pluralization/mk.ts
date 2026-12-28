import { Macedonian } from "../../pluralization.js";

export const mk: Record<string, unknown> = {
  i18n: { plural: { keys: [Symbol.for("one"), Symbol.for("other")], rule: Macedonian.rule() } },
};

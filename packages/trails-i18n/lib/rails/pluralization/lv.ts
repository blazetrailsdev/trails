import { Latvian } from "../../pluralization.js";

export const lv: Record<string, unknown> = {
  i18n: { plural: { keys: [Symbol.for("one"), Symbol.for("other")], rule: Latvian.rule() } },
};

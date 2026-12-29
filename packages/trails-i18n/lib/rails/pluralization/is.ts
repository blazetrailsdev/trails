import { Icelandic } from "../../pluralization.js";

export const is: Record<string, unknown> = {
  i18n: { plural: { keys: [Symbol.for("one"), Symbol.for("other")], rule: Icelandic.rule() } },
};

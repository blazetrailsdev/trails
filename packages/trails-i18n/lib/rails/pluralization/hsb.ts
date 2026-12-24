import { UpperSorbian } from "../../pluralization.js";

export const hsb: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":two", ":few", ":other"], rule: UpperSorbian.rule() } },
};

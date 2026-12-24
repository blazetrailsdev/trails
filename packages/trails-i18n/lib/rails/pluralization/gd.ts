import { ScottishGaelic } from "../../pluralization.js";

export const gd: Record<string, unknown> = {
  i18n: { plural: { keys: [":one", ":two", ":few", ":other"], rule: ScottishGaelic.rule() } },
};

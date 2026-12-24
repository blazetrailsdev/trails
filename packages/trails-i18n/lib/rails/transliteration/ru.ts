import { Russian } from "../../transliteration.js";

export const ru: Record<string, unknown> = {
  i18n: {
    transliterate: {
      rule: Russian.rule(),
    },
  },
};

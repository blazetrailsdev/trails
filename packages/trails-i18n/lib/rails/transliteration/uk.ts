import { Ukrainian } from "../../transliteration.js";

export const uk: Record<string, unknown> = {
  i18n: {
    transliterate: {
      rule: Ukrainian.rule(),
    },
  },
};

export const LocalesHelper = {
  /** The languages in `config.i18n.availableLocales`, each by its own name. */
  localeNames(): Record<string, string> {
    return { en: "English", es: "Español", fr: "Français", de: "Deutsch", ja: "日本語" };
  },
};

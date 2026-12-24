import { expect } from "vitest";
import { LocaleFile, type Translations } from "@blazetrails/vitest-matchers/i18n-spec";

interface RestrictDependentDestroyMatchers<R = unknown> {
  toHaveKeysForRestrictDependentDestroy(): Promise<R>;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, unused-imports/no-unused-vars
  interface Matchers<R, T> extends RestrictDependentDestroyMatchers<R> {}
}

expect.extend({
  async toHaveKeysForRestrictDependentDestroy(filepath: string) {
    const localeFile = new LocaleFile(filepath);
    const localeCode = await localeFile.localeCode();
    const missingKeys: string[] = [];
    const redundantKeys: string[] = [];

    const checkKeys = (scope: string, hash: Translations): void => {
      const errors = hash["errors"] as Translations | undefined;
      const messages = errors?.["messages"] as Translations | undefined;
      const restrictDependentDestroy = messages?.["restrict_dependent_destroy"];
      if (restrictDependentDestroy == null) return;
      if (typeof restrictDependentDestroy === "string") return;
      const h = { ...(restrictDependentDestroy as Translations) };
      const path = `${localeCode}${scope}.errors.messages.restrict_dependent_destroy`;
      for (const key of ["has_one", "has_many"]) {
        if (h[key] == null) missingKeys.push(`${path}.${key}`);
        delete h[key];
      }
      for (const key of Object.keys(h)) redundantKeys.push(`${path}.${key}`);
    };

    const root = (await localeFile.translations())[localeCode] as Translations;
    checkKeys("", root);
    if (root["activemodel"] != null) checkKeys(".activemodel", root["activemodel"] as Translations);
    if (root["activerecord"] != null) {
      checkKeys(".activerecord", root["activerecord"] as Translations);
    }

    return {
      pass: missingKeys.length === 0 && redundantKeys.length === 0,
      message: () => {
        let message = "";
        if (missingKeys.length > 0) {
          message += `expected ${filepath} to contain the following keys :\n- `;
          message += missingKeys.join("\n- ");
        }
        if (redundantKeys.length > 0) {
          if (message !== "") message += "\n";
          message += `expected ${filepath} not to contain the following keys :\n- `;
          message += redundantKeys.join("\n- ");
        }
        return message;
      },
    };
  },
});

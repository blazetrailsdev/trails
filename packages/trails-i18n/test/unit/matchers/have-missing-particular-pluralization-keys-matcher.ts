import { expect } from "vitest";
import { LocaleFile } from "@blazetrails/vitest-matchers/i18n-spec";

interface MissingParticularPluralizationKeysMatchers<R = unknown> {
  toHaveMissingParticularPluralizationKeys(): Promise<R>;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, unused-imports/no-unused-vars
  interface Matchers<R, T> extends MissingParticularPluralizationKeysMatchers<R> {}
}

expect.extend({
  async toHaveMissingParticularPluralizationKeys(filepath: string) {
    const localeFile = new LocaleFile(filepath);

    const keys =
      (await localeFile.locale()).language != null
        ? Object.entries(await localeFile.missingPluralizationKeys()).filter(
            ([key]) => !/\.errors\.messages\.restrict_dependent_destroy$/.test(key),
          )
        : [];

    return {
      pass: keys.length > 0,
      message: () => {
        const flattenedKeys = keys.flatMap(([parent, subkeys]) =>
          subkeys.map((subkey) => [parent, subkey].join(".")),
        );

        return `expected ${filepath} to contain the following pluralization keys :\n- ${flattenedKeys.join("\n- ")}`;
      },
    };
  },
});

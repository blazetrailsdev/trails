import { LocaleFile } from "./locale-file.js";

export interface LocaleFileMatchers<R = unknown> {
  toBeParseable(): Promise<R>;
  toHaveValidPluralizationKeys(): Promise<R>;
  toHaveMissingPluralizationKeys(): Promise<R>;
  toHaveOneTopLevelNamespace(): Promise<R>;
  toBeNamedLikeTopLevelNamespace(): Promise<R>;
  toHaveLegacyInterpolations(): Promise<R>;
  toHaveAValidLocale(): Promise<R>;
  toBeASubsetOf(defaultLocaleFilepath: string): Promise<R>;
  toBeACompleteTranslationOf(defaultLocaleFilepath: string): Promise<R>;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Assertion<T> extends LocaleFileMatchers<T> {}
}

interface MatcherResult {
  pass: boolean;
  message: () => string;
}

function result(pass: boolean, message: string): MatcherResult {
  return { pass, message: () => message };
}

const list = (items: readonly string[]): string => items.join("\n- ");

async function difference(from: string, without: string): Promise<string[]> {
  const kept = await new LocaleFile(without).flattenedTranslations();
  const keys = Object.keys(await new LocaleFile(from).flattenedTranslations());
  return keys.filter((key) => !Object.hasOwn(kept, key));
}

export const matchers = {
  async toBeParseable(filepath: string) {
    const localeFile = new LocaleFile(filepath);
    const pass = await localeFile.isParseable();
    return result(
      pass,
      pass
        ? `expected ${filepath} not to be parseable`
        : `expected ${filepath} to be parseable but got :\n- ${localeFile.errors.unparseable}`,
    );
  },
  async toHaveValidPluralizationKeys(filepath: string) {
    const invalid = await new LocaleFile(filepath).invalidPluralizationKeys();
    return result(
      invalid.length === 0,
      invalid.length === 0
        ? `expected ${filepath} not to have valid pluralization keys`
        : `expected ${filepath} to not contain invalid pluralization keys in the following namespaces :\n- ${list(invalid)}`,
    );
  },
  async toHaveMissingPluralizationKeys(filepath: string) {
    const missing = Object.entries(await new LocaleFile(filepath).missingPluralizationKeys());
    const flattenedKeys = missing.flatMap(([parent, keys]) =>
      keys.map((key) => `${parent}.${key}`),
    );
    return result(
      missing.length > 0,
      missing.length > 0
        ? `expected ${filepath} to contain the following pluralization keys :\n- ${list(flattenedKeys)}`
        : `expected ${filepath} to have missing pluralization keys`,
    );
  },
  async toHaveOneTopLevelNamespace(filepath: string) {
    const pass = await new LocaleFile(filepath).isOneTopLevelNamespace();
    return result(
      pass,
      `expected ${filepath} ${pass ? "not " : ""}to have one top level namespace`,
    );
  },
  async toBeNamedLikeTopLevelNamespace(filepath: string) {
    const pass = await new LocaleFile(filepath).isNamedLikeTopLevelNamespace();
    return result(
      pass,
      `expected ${filepath} ${pass ? "not " : ""}to be named like top level namespace`,
    );
  },
  async toHaveLegacyInterpolations(filepath: string) {
    const pass = /\{\{.+\}\}/.test(new LocaleFile(filepath).content());
    return result(pass, `expected ${filepath} ${pass ? "not " : ""}to have legacy interpolations`);
  },
  async toHaveAValidLocale(filepath: string) {
    const pass = (await new LocaleFile(filepath).locale()).isValid();
    return result(pass, `expected ${filepath} ${pass ? "not " : ""}to have a valid locale`);
  },
  async toBeASubsetOf(filepath: string, defaultLocaleFilepath: string) {
    const superset = await difference(filepath, defaultLocaleFilepath);
    return result(
      superset.length === 0,
      superset.length === 0
        ? `expected ${filepath} not to be a subset of ${defaultLocaleFilepath}`
        : `expected ${filepath} to not include :\n- ${list(superset)}`,
    );
  },
  async toBeACompleteTranslationOf(filepath: string, defaultLocaleFilepath: string) {
    const misses = await difference(defaultLocaleFilepath, filepath);
    return result(
      misses.length === 0,
      misses.length === 0
        ? `expected ${filepath} not to be a complete translation of ${defaultLocaleFilepath}`
        : `expected ${filepath} to include :\n- ${list(misses)}`,
    );
  },
};

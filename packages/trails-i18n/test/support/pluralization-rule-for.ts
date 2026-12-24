import { File } from "@blazetrails/ruby-compat/file";
import { PluralizationFile } from "./pluralization-file.js";

const PLURALIZATIONS_DIR = File.expandPath("../../lib/rails/pluralization", import.meta.dirname);

export interface Language {
  locale: string;
  file: PluralizationFile;
  rule(): Promise<(count: unknown) => string>;
  pluralKeys(): Promise<string[]>;
}

export function pluralizationRuleFor(locale: string): Language {
  const file = new PluralizationFile(File.join(PLURALIZATIONS_DIR, `${locale}.ts`));
  return {
    locale,
    file,
    rule: async () =>
      (await file.traversePath(locale, "i18n", "plural", "rule")) as (count: unknown) => string,
    pluralKeys: async () => (await file.traversePath(locale, "i18n", "plural", "keys")) as string[],
  };
}

import { File } from "@blazetrails/ruby-compat/file";
import { TransliterationFile, type Rule } from "./transliteration-file.js";

const TRANSLITERATIONS_DIR = File.expandPath(
  "../../lib/rails/transliteration",
  import.meta.dirname,
);

export interface Language {
  locale: string;
  file: TransliterationFile;
  rule(): Promise<Rule>;
  t(string: string): Promise<string>;
}

export function transliterationRuleFor(locale: string): Language {
  const file = new TransliterationFile(File.join(TRANSLITERATIONS_DIR, `${locale}.ts`), locale);
  return {
    locale,
    file,
    rule: () => file.rule(),
    t: (string) => file.transliterate(string),
  };
}

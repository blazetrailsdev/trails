import { File } from "@blazetrails/ruby-compat/file";
import { TransliterationFile, type Rule } from "./transliteration-file.js";

const TRANSLITERATIONS_DIR = File.expandPath(
  "../../lib/rails/transliteration",
  import.meta.dirname,
);

const RUBY_RULES = ["ru", "uk"];

export interface Language {
  locale: string;
  file: TransliterationFile;
  rule(): Promise<Rule>;
  t(string: string): Promise<string>;
}

export function transliterationRuleFor(locale: string): Language {
  const file = TransliterationFile.make(
    File.join(TRANSLITERATIONS_DIR, `${locale}.ts`),
    RUBY_RULES.includes(locale) ? ".rb" : ".yml",
  );
  return {
    locale,
    file,
    rule: () => file.rule(),
    t: (string) => file.transliterate(string),
  };
}

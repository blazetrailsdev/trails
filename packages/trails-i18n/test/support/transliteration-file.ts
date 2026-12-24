import { content } from "./ruby-content.js";
import { traversePath } from "./traverse-path.js";

export type Rule = ((string: string) => string) | Record<string, string>;

export abstract class TransliterationFile {
  traversePath = traversePath;

  static make(filepath: string, extname: ".rb" | ".yml"): TransliterationFile {
    switch (extname) {
      case ".rb":
        return new RubyTransliterationFile(filepath);
      case ".yml":
        return new YAMLTransliterationFile(filepath);
    }
  }

  constructor(readonly filepath: string) {}

  abstract content(): Promise<Record<string, unknown>>;

  abstract transliterate(string: string): Promise<string>;

  async rule(): Promise<Rule> {
    const locale = this.filepath.match(/([\w-]+)\.[^.]+$/)![1];
    return (await this.traversePath(locale, "i18n", "transliterate", "rule")) as Rule;
  }
}

export class RubyTransliterationFile extends TransliterationFile {
  content = content;

  async transliterate(string: string): Promise<string> {
    return ((await this.rule()) as (string: string) => string)(string);
  }
}

export class YAMLTransliterationFile extends TransliterationFile {
  content = content;

  async transliterate(string: string): Promise<string> {
    const rule = (await this.rule()) as Record<string, string>;
    return string.replace(/[^\n]/gu, (char) => (Object.hasOwn(rule, char) ? rule[char] : ""));
  }
}

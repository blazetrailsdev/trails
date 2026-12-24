import { PluralizationFile } from "./pluralization-file.js";

export type Rule = ((string: string) => string) | Record<string, string>;

export class TransliterationFile extends PluralizationFile {
  constructor(
    filepath: string,
    private readonly locale: string,
  ) {
    super(filepath);
  }

  async rule(): Promise<Rule> {
    return (await this.traversePath(this.locale, "i18n", "transliterate", "rule")) as Rule;
  }

  async transliterate(string: string): Promise<string> {
    const rule = await this.rule();
    if (typeof rule === "function") return rule(string);
    return string.replace(/[^\n]/gu, (char) => (Object.hasOwn(rule, char) ? rule[char] : ""));
  }
}

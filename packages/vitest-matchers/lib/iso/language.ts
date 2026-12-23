import { LANGUAGES, type SubtagOptions } from "./data.js";
import { Subtag, type Definitions } from "./subtag.js";

export class Language extends Subtag {
  static readonly DEFINITIONS: Definitions = LANGUAGES;
  static readonly DEFAULT_PLURAL_RULE_NAMES: readonly string[] = ["one", "other"];

  readonly pluralRuleNames: readonly string[];

  constructor(code: string, options: SubtagOptions = {}) {
    super(code, options);
    this.pluralRuleNames = options.pluralRuleNames ?? Language.DEFAULT_PLURAL_RULE_NAMES;
  }

  static identify(fullCode: string): Language | null {
    const segments = fullCode.split("-");
    return /^[a-z]{2}$/.test(segments[0]) ? this.find(segments[0]) : null;
  }
}

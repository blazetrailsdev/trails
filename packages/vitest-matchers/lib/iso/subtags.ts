import { LANGUAGES, REGIONS, UN_REGIONS, type SubtagOptions } from "./data.js";

type Definitions = readonly (readonly [code: string, options: SubtagOptions])[];
type SubtagClass<T> = (new (code: string, options?: SubtagOptions) => T) & {
  readonly DEFINITIONS: Definitions;
};

export class Subtag {
  constructor(
    readonly code: string,
    readonly options: SubtagOptions = {},
  ) {}

  static find<T extends Subtag>(this: SubtagClass<T>, code: string): T | null {
    const definition = this.DEFINITIONS.find(([c]) => c === code);
    return definition === undefined ? null : new this(...definition);
  }
}

export class Language extends Subtag {
  static readonly DEFINITIONS: Definitions = LANGUAGES;
  static readonly DEFAULT_PLURAL_RULE_NAMES: readonly string[] = ["one", "other"];
  static readonly DEFAULT_DIRECTION = "ltr";

  readonly pluralRuleNames: readonly string[];
  readonly direction: string;

  constructor(code: string, options: SubtagOptions = {}) {
    super(code, options);
    this.pluralRuleNames = options.pluralRuleNames ?? Language.DEFAULT_PLURAL_RULE_NAMES;
    this.direction = options.direction ?? Language.DEFAULT_DIRECTION;
  }

  static identify(fullCode: string): Language | null {
    const segments = fullCode.split("-");
    return /^[a-z]{2}$/.test(segments[0]) ? this.find(segments[0]) : null;
  }
}

export class Region extends Subtag {
  static readonly DEFINITIONS: Definitions = REGIONS;

  static identify(fullCode: string): Region | null {
    const match = /[-_]([A-Z]{2})$/.exec(fullCode);
    return match ? this.find(match[1]) : null;
  }
}

export class UNRegion extends Region {
  static override readonly DEFINITIONS: Definitions = UN_REGIONS;

  static override identify(fullCode: string): UNRegion | null {
    const match = /-(\d{3})$/.exec(fullCode);
    return match ? this.find(match[1]) : null;
  }
}

export class Tag {
  readonly language: Language | null;
  readonly region: Region | null;

  constructor(private readonly code: string) {
    this.language = Language.identify(code);
    this.region = Region.identify(code) ?? UNRegion.identify(code);
  }

  subtags(): Subtag[] {
    return [this.language, this.region].filter((x) => x != null);
  }

  isValid(): boolean {
    if (this.language == null) return false;
    return this.code.split("-").length === this.subtags().length;
  }
}

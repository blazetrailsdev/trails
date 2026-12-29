import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Tag } from "../iso/tag.js";

export type Translations = { [key: string]: Translations | unknown };

const MODULE = /\.[jt]s$/;

function isSyntaxError(e: unknown): boolean {
  return (
    e instanceof YAML.SyntaxError ||
    e instanceof SyntaxError ||
    (typeof e === "object" && e !== null && "__vitest_rollup_error__" in e)
  );
}

function isTree(value: unknown): value is Translations {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toTree(value: unknown): unknown {
  if (!(value instanceof Map)) return value;
  return Object.fromEntries([...value].map(([key, child]) => [rbObjAsString(key), toTree(child)]));
}

export class LocaleFile {
  static readonly PLURALIZATION_KEYS: readonly string[] = [
    "zero",
    "one",
    "two",
    "few",
    "many",
    "other",
  ];

  readonly errors: {
    unparseable?: string;
    invalidPluralizationKeys?: string[];
    missingPluralizationKeys?: Record<string, string[]>;
  } = {};
  private _content?: string;
  private _translations?: Translations;
  private _flattenedTranslations?: Translations;
  private _locale?: Tag;

  constructor(readonly filepath: string) {}

  content(): string {
    return (this._content ??= File.read(this.filepath));
  }

  async translations(): Promise<Translations> {
    return (this._translations ??= await this.yamlLoadContent());
  }

  async flattenedTranslations(): Promise<Translations> {
    return (this._flattenedTranslations ??= this.flattenTree(
      Object.values(await this.translations())[0] as Translations,
    ));
  }

  async locale(): Promise<Tag> {
    return (this._locale ??= new Tag(await this.localeCode()));
  }

  async localeCode(): Promise<string> {
    return Object.keys(await this.translations())[0];
  }

  async pluralizations(): Promise<Record<string, Translations>> {
    const flattened = Object.entries(this.flattenTree(await this.translations()));
    return Object.fromEntries(
      flattened.filter((entry): entry is [string, Translations] => isTree(entry[1])),
    );
  }

  async invalidPluralizationKeys(): Promise<string[]> {
    const invalid: string[] = [];
    for (const [parent, pluralization] of Object.entries(await this.pluralizations())) {
      if (!Object.keys(pluralization).every((key) => LocaleFile.PLURALIZATION_KEYS.includes(key))) {
        invalid.push(parent);
      }
    }
    if (invalid.length > 0) this.errors.invalidPluralizationKeys = invalid;
    return invalid;
  }

  async missingPluralizationKeys(): Promise<Record<string, string[]>> {
    const returnData: Record<string, string[]> = {};
    const ruleNames = (await this.locale()).language!.pluralRuleNames;
    for (const [parent, pluralization] of Object.entries(await this.pluralizations())) {
      const missingKeys = ruleNames.filter((name) => !Object.hasOwn(pluralization, name));
      if (missingKeys.length > 0) returnData[parent] = missingKeys;
    }
    if (Object.keys(returnData).length > 0) this.errors.missingPluralizationKeys = returnData;
    return returnData;
  }

  async isParseable(): Promise<boolean> {
    try {
      await this.yamlLoadContent();
      return true;
    } catch (e) {
      if (!isSyntaxError(e) && !(e instanceof ArgumentError)) throw e;
      this.errors.unparseable = (e as Error).message;
      return false;
    }
  }

  async hasOneTopLevelNamespace(): Promise<boolean> {
    return Object.keys(await this.translations()).length === 1;
  }

  async isNamedLikeTopLevelNamespace(): Promise<boolean> {
    return (await this.localeCode()) === File.basename(this.filepath, File.extname(this.filepath));
  }

  private flattenTree(data: Translations, prefix = "", result: Translations = {}): Translations {
    for (const [key, value] of Object.entries(data)) {
      const currentPrefix = prefix === "" ? key : `${prefix}.${key}`;
      if (!isTree(value) || this.isPluralizationData(value)) {
        result[currentPrefix] = value;
      } else {
        this.flattenTree(value, currentPrefix, result);
      }
    }
    return result;
  }

  private isPluralizationData(data: Translations): boolean {
    return Object.keys(data).some((k) => LocaleFile.PLURALIZATION_KEYS.includes(k));
  }

  private async yamlLoadContent(): Promise<Translations> {
    if (MODULE.test(this.filepath)) {
      const path = File.expandPath(this.filepath);
      return { ...((await import(path)) as Translations) };
    }
    return toTree(YAML.load(this.content())) as Translations;
  }
}

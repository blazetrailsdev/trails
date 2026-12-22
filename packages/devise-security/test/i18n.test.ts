import { readdir } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { File } from "@blazetrails/ruby-compat/file";

const LOCALES_PATH = `${import.meta.dirname}/../lib/config/locales`;
const BASE_LOCALE = "en";
const PLURAL_KEYS = ["zero", "one", "two", "few", "many", "other"];

type Leaves = Map<string, string>;

function isPlural(value: object): boolean {
  return Object.keys(value).every((key) => PLURAL_KEYS.includes(key));
}

function leaves(tree: object, prefix = "", into: Leaves = new Map()): Leaves {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") into.set(path, value);
    else if (isPlural(value)) into.set(path, value.other);
    else leaves(value, path, into);
  }
  return into;
}

function interpolations(value: string): string[] {
  return [...new Set(value.match(/%\{\w+\}/g) ?? [])].sort();
}

describe("I18nTest", () => {
  let data: Map<string, Leaves>;
  let base: Leaves;

  beforeEach(async () => {
    data = new Map();
    for (const file of await readdir(LOCALES_PATH)) {
      if (File.extname(file) !== ".ts") continue;
      const translations = (await import(`${LOCALES_PATH}/${file}`)) as Record<string, object>;
      for (const [locale, tree] of Object.entries(translations)) data.set(locale, leaves(tree));
    }
    base = data.get(BASE_LOCALE)!;
  });

  it("no missing keys", () => {
    const missingKeys = [...data].flatMap(([locale, translations]) =>
      [...base.keys()].filter((key) => !translations.has(key)).map((key) => `${locale}.${key}`),
    );
    expect(missingKeys).toBeEmpty();
  });

  it("no inconsistent interpolations", () => {
    const inconsistentInterpolations = [...data].flatMap(([locale, translations]) =>
      [...translations]
        .filter(
          ([key, value]) =>
            base.has(key) && interpolations(value).join() !== interpolations(base.get(key)!).join(),
        )
        .map(([key]) => `${locale}.${key}`),
    );
    expect(inconsistentInterpolations).toBeEmpty();
  });
});

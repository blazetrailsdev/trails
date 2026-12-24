import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import {
  generate,
  OUT,
  PORTED_BY_HAND,
  SRC,
  translatePluralization,
} from "./generate-trails-i18n-locales.js";

const COUNTS = [
  -1,
  -2,
  -5,
  -11,
  -21,
  0,
  1,
  1.5,
  0.21,
  0.11,
  1.21,
  -1.5,
  1e-7,
  2n ** 70n + 1n,
  new BigDecimal("1.5"),
  new Rational(1, 2),
  null,
  "1",
  toF(1),
  2,
  3,
  5,
  11,
  21,
];

async function load(file: string): Promise<Record<string, unknown>> {
  return (await import(path.join(OUT, file))) as Record<string, unknown>;
}

type Rules = Record<string, { rule(): (count: unknown) => unknown }>;

/** The ported rule modules, by the name each Ruby file calls them. */
async function ruleModules(): Promise<Rules> {
  const shared = await readdir(path.join(OUT, "../common-pluralizations"));
  const modules = await Promise.all(
    ["pluralization.ts", ...shared.map((file) => `common-pluralizations/${file}`)].map((file) =>
      load(`../${file}`),
    ),
  );
  return Object.assign({}, ...modules) as Rules;
}

async function files(directory: string, extension: string): Promise<string[]> {
  const entries = await readdir(path.join(SRC, directory), { recursive: true });
  return entries
    .filter((entry) => entry.endsWith(extension))
    .map((entry) => path.join(directory, entry))
    .sort();
}

function differences(actual: unknown, expected: unknown, at: string): string[] {
  if (expected instanceof Map) {
    if (typeof actual !== "object" || actual === null || Array.isArray(actual)) return [at];
    const keys = new Set([...expected.keys(), ...Object.keys(actual)]);
    return [...keys].flatMap((key) =>
      expected.has(key) && Object.hasOwn(actual, key)
        ? differences((actual as Record<string, unknown>)[key], expected.get(key), `${at}.${key}`)
        : [`${at}.${key}`],
    );
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return [at];
    return expected.flatMap((value, i) => differences(actual[i], value, `${at}[${i}]`));
  }
  return Object.is(actual, expected) ? [] : [at];
}

function answers(rule: (count: unknown) => unknown): unknown[] {
  return COUNTS.map((count) => {
    try {
      return rule(count);
    } catch (e) {
      return String(e);
    }
  });
}

describe("generate-trails-i18n-locales", () => {
  it("reproduces the committed modules", async () => {
    const modules = await generate(SRC);
    const committed = (await readdir(OUT, { recursive: true })).filter((f) => f.endsWith(".ts"));
    const ported = PORTED_BY_HAND.map((file) => file.replace(/\.rb$/, ".ts"));
    expect([...modules.keys(), ...ported].sort()).toEqual(committed.sort());
    for (const [file, code] of modules) {
      expect(code, file).toBe(await readFile(path.join(OUT, file), "utf8"));
    }
  }, 60_000);

  it("keeps every key and value of the YAML files but a date.order Symbol", async () => {
    const sources = (
      await Promise.all(["locale", "ordinals", "transliteration"].map((dir) => files(dir, ".yml")))
    ).flat();
    expect(sources).toHaveLength(178);
    for (const file of sources) {
      const yaml = YAML.load(await readFile(path.join(SRC, file), "utf8")) as Map<string, unknown>;
      const module = { ...(await load(file.replace(/\.yml$/, ".ts"))) };
      const [translations] = yaml.values() as Iterable<Map<string, unknown>>;
      const date = translations.get("date") as Map<string, unknown> | undefined;
      const order = date?.get("order") as string[] | undefined;
      if (order != null) {
        const written = ["year", "month", "day"];
        for (const [i, part] of order.entries()) {
          const name = written.find((unit) => part === `:${unit}` || part === unit);
          expect(name, `${file} date.order`).toBeDefined();
          order[i] = name!;
        }
      }
      expect(differences(module, yaml, file)).toEqual([]);
    }
  }, 60_000);

  it("pins the values a careless translation would change", async () => {
    const unnumbered = new Set<string>();
    const translated = new Set<string>();
    for (const file of await files("locale", ".yml")) {
      const [locale] = Object.values(await load(file.replace(/\.yml$/, ".ts"))) as [
        Record<string, Record<string, unknown>>,
      ];
      for (const name of ["month_names", "abbr_month_names"]) {
        const names = locale.date?.[name] as unknown[] | undefined;
        if (names == null) continue;
        expect(names, `${file} ${name}`).toHaveLength(13);
        expect(names[0], `${file} ${name}`).toBeNull();
      }
      const walk = (value: unknown, key: string): void => {
        if (typeof value === "object" && value !== null) {
          for (const [k, child] of Object.entries(value)) walk(child, k);
        } else if (key === "precision") {
          if (typeof value !== "number") unnumbered.add(file);
        } else if (key === "significant" || key === "strip_insignificant_zeros") {
          if (typeof value !== "boolean") translated.add(file);
        }
      };
      walk(locale, "");
    }
    expect([...translated]).toEqual(["locale/or.yml", "locale/pap-AW.yml", "locale/pap-CW.yml"]);
    expect([...unnumbered]).toEqual(["locale/dz.yml"]);
    const { tt } = (await load("locale/tt.ts")) as {
      tt: { errors: { template: { body: string } } };
    };
    expect(tt.errors.template.body).toBe(":");
  }, 60_000);

  it("gives each pluralization module the keys and rule its Ruby file names", async () => {
    const sources = await files("pluralization", ".rb");
    expect(sources).toHaveLength(112);
    const LIB = path.join(SRC, "../lib/rails_i18n/common_pluralizations");
    const shared = (
      await Promise.all(
        (await readdir(LIB)).map(async (file) => await readFile(path.join(LIB, file), "utf8")),
      )
    ).join("\n");
    const rules = await ruleModules();
    const symbols = (source: string) => source.match(/:\w+/g)!;
    for (const file of sources) {
      const source = await readFile(path.join(SRC, file), "utf8");
      const name = source.match(/Pluralization::(\w+)/)![1];
      const literal = source.split(/:keys\s*=>/)[1];
      const definition = shared.split(new RegExp(`module ${name}\\b`))[1];
      const keys = symbols((literal ?? definition.split(/:keys\s*=>/)[1]).split("]")[0]);
      const rule = rules[name].rule();

      const locale = path.basename(file, ".rb");
      const module = await load(file.replace(/\.rb$/, ".ts"));
      expect(Object.keys(module), file).toEqual([locale]);
      const { plural } = (module[locale] as { i18n: { plural: Record<string, unknown> } }).i18n;
      expect(plural.keys, file).toEqual(keys);
      expect(rbObjIsProc(plural.rule), file).toBe(true);
      expect(answers(plural.rule as (count: unknown) => string), file).toEqual(answers(rule));
    }
  }, 60_000);

  it("refuses a Ruby file of an unknown shape", async () => {
    await expect(
      translatePluralization("pluralization/ru.rb", "{ :ru => { :plural => {} } }"),
    ).rejects.toThrow("pluralization/ru.rb has no known pluralization shape");
    await expect(
      translatePluralization(
        "pluralization/ru.rb",
        "require 'rails_i18n/common_pluralizations/other'\n::RailsI18n::Pluralization::Other.with_locale(:uk)",
      ),
    ).rejects.toThrow("pluralization/ru.rb holds the locale uk");
  });
});

import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { YAML } from "../packages/ruby-compat/lib/yaml.js";
import { localeModule, REPO_ROOT, toTree, type Tree, writeModules } from "./locale-modules.js";

export const SRC = join(REPO_ROOT, "vendor/rails-i18n/v8.1.2/rails");
export const OUT = join(REPO_ROOT, "packages/trails-i18n/lib/rails");

/** The Ruby files whose bodies are code, ported by hand. */
export const PORTED_BY_HAND = [
  "ordinals/fr-CA.rb",
  "ordinals/fr-CH.rb",
  "ordinals/fr-FR.rb",
  "ordinals/fr.rb",
  "ordinals/gd.rb",
  "transliteration/ru.rb",
  "transliteration/uk.rb",
];

const DIRECTORIES = ["locale", "ordinals", "pluralization", "transliteration"];
const LIB = "../..";
const WITH_LOCALE =
  /^\s*require 'rails_i18n\/common_pluralizations\/(\w+)'\s+(?:::)?RailsI18n::Pluralization::(\w+)\.with_locale\(:(?:'([\w-]+)'|(\w+))\)\s*$/;
const LITERAL =
  /^\s*require 'rails_i18n\/pluralization'\s+\{ :(?:'([\w-]+)'|(\w+)) => \{\s*:'i18n' => \{\s*:plural => \{\s*:keys => \[((?::\w+(?:, )?)+)\],\s*:rule => (?:::)?RailsI18n::Pluralization::(\w+)\.rule \}\}\}\}\s*$/;

function assertLocale(file: string, locale: string): void {
  if (locale !== basename(file).replace(/\.\w+$/, "")) {
    throw new Error(`${file} holds the locale ${locale}`);
  }
}

/** The TS spelling of a parsed YAML value: JSON, with each Symbol as `Symbol.for("name")`. */
function literal(value: unknown): string {
  if (typeof value === "symbol") return `Symbol.for(${JSON.stringify(value.description)})`;
  if (Array.isArray(value)) return `[${value.map(literal).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  return `{${Object.entries(value)
    .map(([key, child]) => `${JSON.stringify(key)}:${literal(child)}`)
    .join(",")}}`;
}

/** Translates one YAML file, keeping every key and value. */
export async function translateYaml(file: string, source: string): Promise<string> {
  const tree = toTree(YAML.load(source)) as Tree;
  const [locale, ...rest] = Object.keys(tree);
  if (rest.length > 0) throw new Error(`${file} holds several locales`);
  assertLocale(file, locale);
  const translations = tree[locale] as Tree;
  return localeModule(join(OUT, file.replace(/\.yml$/, ".ts")), literal(translations));
}

/** Translates one pluralization file, which names a shared module or spells out its hash. */
export async function translatePluralization(file: string, source: string): Promise<string> {
  const filepath = join(OUT, file.replace(/\.rb$/, ".ts"));
  const shared = WITH_LOCALE.exec(source);
  if (shared !== null) {
    const [, path, name, quoted, bare] = shared;
    const locale = quoted ?? bare;
    assertLocale(file, locale);
    return localeModule(
      filepath,
      `${name}.withLocale(${JSON.stringify(locale)})[${JSON.stringify(locale)}]`,
      `import { ${name} } from "${LIB}/common-pluralizations/${path.replaceAll("_", "-")}.js";\n\n`,
    );
  }
  const match = LITERAL.exec(source);
  if (match !== null) {
    const [, quoted, bare, keys, name] = match;
    assertLocale(file, quoted ?? bare);
    return localeModule(
      filepath,
      `{ i18n: { plural: { keys: ${literal(keys.split(", ").map((key) => Symbol.for(key.slice(1))))}, rule: ${name}.rule() } } }`,
      `import { ${name} } from "${LIB}/pluralization.js";\n\n`,
    );
  }
  throw new Error(`${file} has no known pluralization shape`);
}

/** The TS module of every generated file in `src`, by its path. */
export async function generate(src: string): Promise<Map<string, string>> {
  const modules = new Map<string, string>();
  const files = (await readdir(src, { recursive: true })).filter(
    (file) => DIRECTORIES.includes(file.split("/")[0]) && /\.\w+$/.test(file),
  );
  for (const file of files.sort()) {
    if (PORTED_BY_HAND.includes(file)) continue;
    const source = await readFile(join(src, file), "utf8");
    if (file.endsWith(".yml")) {
      modules.set(file.replace(/\.yml$/, ".ts"), await translateYaml(file, source));
    } else if (dirname(file) === "pluralization") {
      modules.set(file.replace(/\.rb$/, ".ts"), await translatePluralization(file, source));
    } else {
      throw new Error(`${file} is Ruby code: port it by hand and list it in PORTED_BY_HAND`);
    }
  }
  return modules;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeModules(OUT, await generate(SRC));
}

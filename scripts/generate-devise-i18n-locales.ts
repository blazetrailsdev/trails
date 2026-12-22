/**
 * Generates the locale modules `DeviseI18n::Railtie` puts on the I18n load path
 * from devise-i18n's `rails/locales/*.yml`, one TS module per YAML file.
 *
 * Every key keeps its YAML spelling except the ones trails looks up under
 * another name: a `devise.mailer` key names a mailer template, whose file is
 * kebab-cased, and `password_confirmation`, `current_password` and
 * `remember_me` name virtual attributes, whose accessors are camelCased.
 *
 * Run with `pnpm tsx scripts/generate-devise-i18n-locales.ts`.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";
import { YAML } from "../packages/ruby-compat/lib/yaml.js";

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "../..");
export const SRC = join(REPO_ROOT, "vendor/devise-i18n/v1.12.1/rails/locales");
export const OUT = join(REPO_ROOT, "packages/devise-i18n/lib/rails/locales");

const VIRTUAL_ATTRIBUTES: Record<string, string> = {
  current_password: "currentPassword",
  password_confirmation: "passwordConfirmation",
  remember_me: "rememberMe",
};

type Tree = { [key: string]: Tree | string | null };

function toTree(value: unknown): Tree | string | null {
  if (!(value instanceof Map)) return value as string | null;
  return Object.fromEntries([...value].map(([key, child]) => [key as string, toTree(child)]));
}

function renameKeys(tree: Tree, rename: (key: string) => string): Tree {
  return Object.fromEntries(Object.entries(tree).map(([key, value]) => [rename(key), value]));
}

/** Translates one locale file into its TS module. */
export async function translate(locale: string, source: string): Promise<string> {
  const translations = (toTree(YAML.load(source)) as Tree)[locale] as Tree;
  const attributes = (translations.activerecord as Tree).attributes as Tree;
  attributes.user = renameKeys(attributes.user as Tree, (key) => VIRTUAL_ATTRIBUTES[key] ?? key);
  const devise = translations.devise as Tree;
  devise.mailer = renameKeys(devise.mailer as Tree, (key) => key.replaceAll("_", "-"));

  const body = `Record<string, unknown> = ${JSON.stringify(translations)};`;
  const code = /^[a-z]+$/.test(locale)
    ? `export const ${locale}: ${body}`
    : `const locale: ${body}\nexport { locale as ${JSON.stringify(locale)} };`;
  const filepath = join(OUT, `${locale}.ts`);
  return prettier.format(code, { ...(await prettier.resolveConfig(filepath)), filepath });
}

/** The TS module of every locale file in `src`, by locale. */
export async function generate(src: string): Promise<Map<string, string>> {
  const modules = new Map<string, string>();
  for (const file of (await readdir(src)).sort()) {
    const locale = basename(file, ".yml");
    modules.set(locale, await translate(locale, await readFile(join(src, file), "utf8")));
  }
  return modules;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(OUT, { recursive: true });
  for (const [locale, code] of await generate(SRC)) {
    await writeFile(join(OUT, `${locale}.ts`), code);
  }
}
